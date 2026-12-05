import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { INITIAL_MEDS, INITIAL_PETS, OFFICIAL_DISCLAIMER } from "@/data/demoData";
import { detectCategory, EMPTY_VITALS, evaluateTriageRuleEngine } from "@/lib/triageEngine";

function verifyLineSignature(rawBody: string, signature: string, secret: string): boolean {
  const hash = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("base64");
  return hash === signature;
}

function buildHandoverFlexMessage(handover: ReturnType<typeof evaluateTriageRuleEngine>) {
  const headerColor =
    handover.level === "red"
      ? "#D9383A"
      : handover.level === "amber"
      ? "#D9820B"
      : "#168A56";

  return {
    type: "flex",
    altText: `PawRelay 事前檢傷結果：${handover.actionTitle}`,
    contents: {
      type: "bubble",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: headerColor,
        contents: [
          {
            type: "text",
            text: "PawRelay｜30 秒急診預先交接單",
            color: "#FFFFFF",
            weight: "bold",
            size: "sm",
          },
          {
            type: "text",
            text: handover.actionTitle,
            color: "#FFFFFF",
            weight: "bold",
            size: "md",
            wrap: true,
            margin: "xs",
          },
        ],
      },
      body: {
        type: "box",
        layout: "vertical",
        spacing: "sm",
        contents: [
          {
            type: "text",
            text: `主訴與時間軸：${handover.chiefComplaintTimeline}`,
            size: "sm",
            wrap: true,
          },
          {
            type: "text",
            text: `再評估時間窗：${handover.reevalWindow}`,
            size: "xs",
            color: "#555555",
            wrap: true,
          },
          {
            type: "separator",
            margin: "md",
          },
          {
            type: "text",
            text: OFFICIAL_DISCLAIMER,
            size: "xxs",
            color: "#777777",
            wrap: true,
            margin: "sm",
          },
        ],
      },
    },
  };
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    service: "PawRelay LINE Messaging API Webhook",
    configured: Boolean(process.env.LINE_CHANNEL_SECRET && process.env.LINE_CHANNEL_ACCESS_TOKEN),
  });
}

export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const secret = process.env.LINE_CHANNEL_SECRET;
  const accessToken = process.env.LINE_CHANNEL_ACCESS_TOKEN;

  if (secret) {
    const signature = req.headers.get("x-line-signature") || "";
    if (!verifyLineSignature(rawBody, signature, secret)) {
      return NextResponse.json({ error: "Invalid LINE signature" }, { status: 401 });
    }
  }

  try {
    const body = JSON.parse(rawBody);
    const events = body.events || [];

    for (const event of events) {
      if (event.type === "message" && event.message?.type === "text" && event.replyToken) {
        const userText: string = event.message.text || "";
        const demoPet = INITIAL_PETS[0];
        const category = detectCategory(userText);
        const handover = evaluateTriageRuleEngine({
          pet: demoPet,
          activeMeds: INITIAL_MEDS.filter((m) => m.petId === demoPet.id),
          symptomText: userText,
          category,
          answers: {},
          vitals: EMPTY_VITALS,
          hasMedia: false,
        });

        const flex = buildHandoverFlexMessage(handover);

        if (accessToken) {
          await fetch("https://api.line.me/v2/bot/message/reply", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${accessToken}`,
            },
            body: JSON.stringify({
              replyToken: event.replyToken,
              messages: [flex],
            }),
          });
        }
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Webhook parse error" },
      { status: 400 }
    );
  }
}
