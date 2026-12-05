import { translateVetQueryToEnglish } from "@/lib/vetTerms";
import { JournalArticle } from "@/types/pet";

export type JournalFilterKey = "all" | "JAVMA" | "JVIM" | "JVECC" | "VOP";

export interface JournalSearchOptions {
  query: string;
  journal: JournalFilterKey;
  trialsOnly: boolean;
  consensusOnly: boolean;
  openAccessOnly: boolean;
  recentOnly: boolean;
  sort: "date" | "relevance";
}

export interface JournalSearchResponse {
  hitCount: number;
  articles: JournalArticle[];
  translatedQuery?: string;
  wasTranslated: boolean;
  fromCache?: boolean;
}

const JOURNAL_PUBMED_FILTERS: Record<JournalFilterKey, string> = {
  all: '("J Am Vet Med Assoc"[Journal] OR "J Vet Intern Med"[Journal] OR "J Vet Emerg Crit Care (San Antonio)"[Journal] OR "Vet Ophthalmol"[Journal] OR "J Small Anim Pract"[Journal])',
  JAVMA: '"J Am Vet Med Assoc"[Journal]',
  JVIM: '"J Vet Intern Med"[Journal]',
  JVECC: '("J Vet Emerg Crit Care (San Antonio)"[Journal] OR "J Vet Emerg Crit Care"[Journal])',
  VOP: '"Vet Ophthalmol"[Journal]',
};

// Simple in-memory LRU cache (prevents NCBI 429 rate-limit when toggling filters rapidly)
const QUERY_CACHE = new Map<string, { ts: number; data: JournalSearchResponse }>();
const CACHE_TTL_MS = 5 * 60 * 1000;

function getText(parent: Element, selector: string): string {
  return parent.querySelector(selector)?.textContent?.replace(/\s+/g, " ").trim() || "";
}

async function fetchWithRetry(url: string, retries = 1): Promise<Response> {
  const res = await fetch(url);
  if (res.status === 429 && retries > 0) {
    await new Promise((r) => setTimeout(r, 900));
    return fetchWithRetry(url, retries - 1);
  }
  return res;
}

export async function searchVeterinaryJournals(
  opts: JournalSearchOptions
): Promise<JournalSearchResponse> {
  const { translated, wasTranslated } = translateVetQueryToEnglish(opts.query);
  const cacheKey = JSON.stringify({ ...opts, query: translated });

  const cached = QUERY_CACHE.get(cacheKey);
  if (cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return { ...cached.data, fromCache: true };
  }

  const parts: string[] = [`(${translated})`, JOURNAL_PUBMED_FILTERS[opts.journal]];

  if (opts.trialsOnly) {
    parts.push(
      '("Clinical Trial"[Publication Type] OR "Randomized Controlled Trial"[Publication Type] OR "clinical trial"[Title/Abstract] OR "prospective"[Title])'
    );
  }
  if (opts.consensusOnly) {
    parts.push('("ACVIM"[Title/Abstract] OR "consensus"[Title] OR "Guideline"[Publication Type])');
  }
  if (opts.openAccessOnly) {
    parts.push('"pubmed pmc"[Filter]');
  }
  if (opts.recentOnly) {
    const year = new Date().getFullYear();
    parts.push(`("${year - 5}/01/01"[Date - Publication] : "3000"[Date - Publication])`);
  }

  const term = parts.join(" AND ");

  const esearchUrl = new URL("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi");
  esearchUrl.searchParams.set("db", "pubmed");
  esearchUrl.searchParams.set("term", term);
  esearchUrl.searchParams.set("retmode", "json");
  esearchUrl.searchParams.set("retmax", "12");
  esearchUrl.searchParams.set("sort", opts.sort === "date" ? "pub+date" : "relevance");

  const searchRes = await fetchWithRetry(esearchUrl.toString());
  if (!searchRes.ok) {
    throw new Error(
      searchRes.status === 429
        ? "PubMed 短時間請求過於頻繁（429），請稍候 2 秒再試。"
        : `PubMed 檢索連線失敗 (HTTP ${searchRes.status})`
    );
  }

  const searchJson = await searchRes.json();
  const idList: string[] = searchJson?.esearchresult?.idlist || [];
  const hitCount = Number(searchJson?.esearchresult?.count || 0);

  if (idList.length === 0) {
    const emptyRes: JournalSearchResponse = {
      hitCount: 0,
      articles: [],
      translatedQuery: translated,
      wasTranslated,
    };
    QUERY_CACHE.set(cacheKey, { ts: Date.now(), data: emptyRes });
    return emptyRes;
  }

  const efetchUrl = new URL("https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi");
  efetchUrl.searchParams.set("db", "pubmed");
  efetchUrl.searchParams.set("id", idList.join(","));
  efetchUrl.searchParams.set("retmode", "xml");

  const fetchRes = await fetchWithRetry(efetchUrl.toString());
  if (!fetchRes.ok) {
    throw new Error(`PubMed 摘要讀取失敗 (HTTP ${fetchRes.status})`);
  }

  const xmlText = await fetchRes.text();
  const doc = new DOMParser().parseFromString(xmlText, "application/xml");
  const articleNodes = Array.from(doc.querySelectorAll("PubmedArticle"));

  const articles: JournalArticle[] = articleNodes.map((node) => {
    const pmid = getText(node, "MedlineCitation > PMID");
    const title = getText(node, "ArticleTitle") || "Untitled Veterinary Article";
    const journal =
      getText(node, "Journal > ISOAbbreviation") ||
      getText(node, "Journal > Title") ||
      "Veterinary Journal";

    const pubYear =
      getText(node, "JournalIssue > PubDate > Year") ||
      getText(node, "JournalIssue > PubDate > MedlineDate").slice(0, 4) ||
      "";
    const pubMonth = getText(node, "JournalIssue > PubDate > Month");
    const pubDate = [pubYear, pubMonth].filter(Boolean).join(" ") || "N/A";

    const authorNodes = Array.from(node.querySelectorAll("AuthorList > Author")).slice(0, 4);
    const authors = authorNodes
      .map((a) => {
        const last = getText(a, "LastName");
        const init = getText(a, "Initials");
        const collective = getText(a, "CollectiveName");
        return collective || [last, init].filter(Boolean).join(" ");
      })
      .filter(Boolean);

    const abstractNodes = Array.from(node.querySelectorAll("Abstract > AbstractText"));
    const abstract = abstractNodes.length
      ? abstractNodes
          .map((ab) => {
            const label = ab.getAttribute("Label");
            const txt = ab.textContent?.replace(/\s+/g, " ").trim() || "";
            return label ? `${label}: ${txt}` : txt;
          })
          .join(" ")
      : "此篇文獻未於 PubMed 提供公開摘要，請點擊原文連結查閱。";

    const articleIds = Array.from(node.querySelectorAll("PubmedData > ArticleIdList > ArticleId"));
    const doi = articleIds.find((el) => el.getAttribute("IdType") === "doi")?.textContent?.trim();
    const pmcid = articleIds.find((el) => el.getAttribute("IdType") === "pmc")?.textContent?.trim();

    const pubTypes = Array.from(node.querySelectorAll("PublicationTypeList > PublicationType")).map(
      (pt) => pt.textContent?.toLowerCase() || ""
    );

    const titleLower = title.toLowerCase();
    const isClinicalTrial =
      pubTypes.some((t) => t.includes("clinical trial") || t.includes("randomized")) ||
      /clinical trial|randomized|prospective/i.test(titleLower);

    const isConsensus =
      pubTypes.some((t) => t.includes("guideline")) ||
      /consensus|acvim|guideline/i.test(titleLower);

    return {
      pmid,
      title,
      journal,
      pubDate,
      authors: authors.length ? authors : ["Veterinary Research Group"],
      abstract,
      doi,
      pubmedUrl: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
      pmcUrl: pmcid ? `https://pmc.ncbi.nlm.nih.gov/articles/${pmcid}/` : undefined,
      isOpenAccess: Boolean(pmcid),
      isClinicalTrial,
      isConsensus,
      source: "PubMed",
    };
  });

  const payload: JournalSearchResponse = {
    hitCount,
    articles,
    translatedQuery: translated,
    wasTranslated,
  };
  QUERY_CACHE.set(cacheKey, { ts: Date.now(), data: payload });
  return payload;
}
