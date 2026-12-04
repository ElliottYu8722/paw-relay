import { NextRequest, NextResponse } from "next/server";
import { JournalArticle } from "@/types/pet";

const JOURNAL_FILTERS: Record<string, string> = {
  all: '(JOURNAL:"J Am Vet Med Assoc" OR JOURNAL:"J Vet Intern Med" OR JOURNAL:"J Vet Emerg Crit Care" OR JOURNAL:"Vet Ophthalmol" OR JOURNAL:"J Small Anim Pract")',
  JAVMA: 'JOURNAL:"J Am Vet Med Assoc"',
  JVIM: 'JOURNAL:"J Vet Intern Med"',
  JVECC: 'JOURNAL:"J Vet Emerg Crit Care"',
  VOP: 'JOURNAL:"Vet Ophthalmol"',
};

function stripHtmlTags(raw: string): string {
  return raw
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

interface EuropePmcHit {
  pmid?: string;
  id?: string;
  title?: string;
  journalTitle?: string;
  pubYear?: string;
  firstPublicationDate?: string;
  authorString?: string;
  abstractText?: string;
  doi?: string;
  isOpenAccess?: string;
  pmcid?: string;
  pubTypeList?: { pubType?: string[] };
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "feline diabetes mellitus").trim();
  const journal = searchParams.get("journal") || "all";
  const trialsOnly = searchParams.get("trials") === "true";
  const consensusOnly = searchParams.get("consensus") === "true";
  const openAccessOnly = searchParams.get("oa") === "true";
  const recentOnly = searchParams.get("recent") !== "false";
  const sort = searchParams.get("sort") === "date" ? "P_PDATE_D desc" : "RELEVANCE";

  const journalClause = JOURNAL_FILTERS[journal] || JOURNAL_FILTERS.all;
  const parts: string[] = [`(${q})`, journalClause];

  if (trialsOnly) {
    parts.push('(PUB_TYPE:"Clinical Trial" OR PUB_TYPE:"Randomized Controlled Trial" OR "clinical trial" OR "prospective study")');
  }
  if (consensusOnly) {
    parts.push('("ACVIM consensus" OR "consensus statement" OR "guidelines")');
  }
  if (openAccessOnly) {
    parts.push("OPEN_ACCESS:y");
  }
  if (recentOnly) {
    const currentYear = new Date().getFullYear();
    parts.push(`PUB_YEAR:[${currentYear - 5} TO ${currentYear + 1}]`);
  }

  const finalQuery = parts.join(" AND ");
  const endpoint = new URL("https://www.ebi.ac.uk/europepmc/webservices/rest/search");
  endpoint.searchParams.set("query", finalQuery);
  endpoint.searchParams.set("resultType", "core");
  endpoint.searchParams.set("format", "json");
  endpoint.searchParams.set("pageSize", "12");
  if (sort !== "RELEVANCE") {
    endpoint.searchParams.set("sort", sort);
  }

  try {
    const res = await fetch(endpoint.toString(), {
      headers: {
        Accept: "application/json",
        "User-Agent": "PawRelay-VetCare/0.1 (Veterinary Evidence Search)",
      },
      next: { revalidate: 300 },
    });

    if (!res.ok) {
      throw new Error(`Europe PMC HTTP ${res.status}`);
    }

    const data = await res.json();
    const hits: EuropePmcHit[] = data?.resultList?.result || [];

    const articles: JournalArticle[] = hits.map((hit) => {
      const pubTypes = hit.pubTypeList?.pubType || [];
      const titleLower = (hit.title || "").toLowerCase();
      const abstractClean = hit.abstractText
        ? stripHtmlTags(hit.abstractText)
        : "此篇文獻於索引端未提供完整公開摘要，請點擊下方 PubMed / DOI 原文連結閱讀。";

      const isClinicalTrial =
        pubTypes.some((t) => /trial|randomized/i.test(t)) ||
        /clinical trial|randomized|prospective/i.test(titleLower);

      const isConsensus =
        /consensus|guideline/i.test(titleLower) ||
        /ACVIM/i.test(hit.title || "");

      const pmid = hit.pmid || hit.id || "";
      const isOpenAccess = hit.isOpenAccess === "Y" || Boolean(hit.pmcid);

      return {
        pmid,
        title: stripHtmlTags(hit.title || "Untitled Veterinary Article"),
        journal: hit.journalTitle || "Veterinary Journal",
        pubDate: hit.firstPublicationDate || hit.pubYear || "N/A",
        authors: hit.authorString
          ? hit.authorString.split(",").map((a) => a.trim()).slice(0, 4)
          : ["Unknown Author"],
        abstract: abstractClean,
        doi: hit.doi,
        pubmedUrl: hit.pmid
          ? `https://pubmed.ncbi.nlm.nih.gov/${hit.pmid}/`
          : hit.doi
          ? `https://doi.org/${hit.doi}`
          : "https://europepmc.org/",
        pmcUrl: hit.pmcid
          ? `https://pmc.ncbi.nlm.nih.gov/articles/${hit.pmcid}/`
          : undefined,
        isOpenAccess,
        isClinicalTrial,
        isConsensus,
        source: "Europe PMC",
      };
    });

    // Optional Gemini Traditional Chinese Clinical Synthesis when GEMINI_API_KEY is configured
    let aiSynthesis: string | null = null;
    const geminiKey = process.env.GEMINI_API_KEY;
    if (geminiKey && articles.length > 0) {
      try {
        const topContext = articles
          .slice(0, 3)
          .map(
            (a, idx) =>
              `[${idx + 1}] ${a.title} (${a.journal}, ${a.pubDate})\nAbstract: ${a.abstract.slice(0, 650)}`
          )
          .join("\n\n");

        const gemRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text: `你是協助執業獸醫師的實證醫學文獻整理助手。請用繁體中文、條列 3 點精簡重點整理以下最新獸醫文獻（附編號引用 [1][2][3]），僅供執業獸醫師參考，勿自行捏造未出現在摘要中的劑量或結論：\n\n查詢關鍵字：${q}\n\n${topContext}`,
                    },
                  ],
                },
              ],
            }),
          }
        );
        if (gemRes.ok) {
          const gemJson = await gemRes.json();
          aiSynthesis =
            gemJson?.candidates?.[0]?.content?.parts?.[0]?.text || null;
        }
      } catch {
        aiSynthesis = null;
      }
    }

    return NextResponse.json({
      ok: true,
      query: q,
      hitCount: data?.hitCount ?? articles.length,
      articles,
      aiSynthesis,
      aiEnabled: Boolean(geminiKey),
    });
  } catch (err) {
    return NextResponse.json(
      {
        ok: false,
        error: err instanceof Error ? err.message : "Journal search failed",
        articles: [],
        aiSynthesis: null,
        aiEnabled: Boolean(process.env.GEMINI_API_KEY),
      },
      { status: 502 }
    );
  }
}
