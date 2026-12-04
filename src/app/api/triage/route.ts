import { NextRequest, NextResponse } from "next/server";
import { OFFICIAL_DISCLAIMER } from "@/data/demoData";
import { evaluateTriageRuleEngine, TriageInput } from "@/lib/triageEngine";

export async function POST(req: NextRequest) {
  try {
    const payload = (await req.json()) as TriageInput;
    // Always run deterministic guardrail engine first (Zero False Negative floor)
    const handover = evaluateTriageRuleEngine(payload);

    // Optional Gemini enhancement ONLY for structuring symptom phrasing (never downgrades red flag, never diagnoses)
    const geminiKey = process.env.GEMINI_API_KEY;
    let aiMode: "rule-guardrail" | "hybrid-gemini-guardrail" = "rule-guardrail";

    if (geminiKey && payload.symptomText) {
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [
                {
                  parts: [
                    {
                      text: `請將以下飼主口語描述濃縮為 1 句客觀臨床觀察時間軸（繁體中文、35字以內），嚴禁出現任何病名、疑似診斷或用藥建議：\n${payload.symptomText}`,
                    },
                  ],
                },
              ],
            }),
          }
        );
        if (res.ok) {
          const data = await res.json();
          const refined = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
          if (refined) {
            handover.chiefComplaintTimeline = refined;
            aiMode = "hybrid-gemini-guardrail";
          }
        }
      } catch {
        // Fallback silently to deterministic rule engine
      }
    }

    return NextResponse.json({
      ok: true,
      aiMode,
      disclaimer: OFFICIAL_DISCLAIMER,
      handover,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Invalid triage payload" },
      { status: 400 }
    );
  }
}
