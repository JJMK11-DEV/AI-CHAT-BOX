const express = require("express");
const { createClient } = require("@supabase/supabase-js");
const cors = require("cors");

const app = express();
app.use(express.json());
app.use(cors());

const supabaseUrl = "https://yqgjtsfzezjhjjrermrn.supabase.co";
const supabaseAnonKey =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InlxZ2p0c2Z6ZXpqaGpqcmVybXJuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODIyOTI4ODUsImV4cCI6MjA5Nzg2ODg4NX0.Cy7X3yqzLSqmQpzfR_4JVRx81N5259WEL5GsZRKjevk";

const supabase = createClient(supabaseUrl, supabaseAnonKey);

function extractKenyanPhoneToE164(text) {
  if (!text) return null;
  const cleaned = String(text).trim();

  // E.164: +XXXXXXXXXXX...
  const e164Match = cleaned.match(/\+\d{10,15}\b/);
  if (e164Match) return e164Match[0];

  // Kenyan local: 07XXXXXXXX or 01XXXXXXXX
  const localMatch = cleaned.match(/\b0(7\d{8}|1\d{8})\b/);
  if (localMatch) return `+254${localMatch[0].slice(1)}`;

  // Kenyan: 2547XXXXXXXX or 2541XXXXXXXX (no plus)
  const noPlusMatch = cleaned.match(/\b254(7\d{8}|1\d{8})\b/);
  if (noPlusMatch) return `+${noPlusMatch[0]}`;

  return null;
}

app.get("/", (req, res) => res.json({ ok: true }));

app.post("/chat", async (req, res) => {
  try {
    const { businessId, conversationId, message } = req.body || {};
    if (!businessId || !message) {
      return res.status(400).json({ error: "businessId and message required" });
    }
app.post("/vapi-tools", async (req, res) => {
  try {
    // Vapi sends { message: { type:"tool-calls", toolCallList:[...], call:{...} } }
    const payload = req.body?.message ? req.body.message : req.body;

    const toolCall = payload?.toolCallList?.[0];
    if (!toolCall) {
      return res.status(400).json({ error: "Missing toolCallList[0]" });
    }

    const toolCallId = toolCall.id || toolCall.toolCallId; // depending on shape
    const args =
      typeof toolCall.function?.arguments === "string"
        ? JSON.parse(toolCall.function.arguments)
        : (toolCall.function?.arguments || toolCall.arguments || {});

    const { businessId, conversationId, message } = args;

    // Call your existing /chat logic internally by reusing the same handler function if you have one.
    // If your /chat logic is inline, simplest is to POST to your own server:
    const chatRes = await fetch("http://localhost:3000/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ businessId, conversationId, message }),
    });

    const chatJson = await chatRes.json();

    // Pick what the model should see
    const assistantMsg =
      (chatJson.messages || []).slice().reverse().find((m) => m.role === "assistant")?.content ||
      "Sorry—something went wrong.";

    return res.json({
      results: [
        {
          toolCallId: toolCallId,
          result: {
            conversationId: chatJson.conversationId,
            reply: assistantMsg,
            extractedPhone: chatJson.extractedPhone ?? null,
          },
        },
      ],
    });
  } catch (e) {
    return res.status(500).json({
      results: [
        {
          toolCallId: req.body?.message?.toolCallList?.[0]?.id,
          result: { error: true, message: String(e?.message || e) },
        },
      ],
    });
  }
});

    // Load business (for stub reply)
    const biz = await supabase
      .from("businesses")
      .select("id,name")
      .eq("id", businessId)
      .single();

    if (biz.error) return res.status(500).json({ step: "load business", error: biz.error });

    // Resolve conversation
    let convId = conversationId;

    if (convId) {
      const existing = await supabase
        .from("conversations")
        .select("id,business_id,customer_identifier,status,created_at")
        .eq("id", convId)
        .single();

      if (existing.error) {
        return res.status(400).json({ error: "Invalid conversationId", details: existing.error.message });
      }

      if (existing.data.business_id !== businessId) {
        return res.status(400).json({ error: "conversationId does not belong to businessId" });
      }
    } else {
      const conv = await supabase
        .from("conversations")
        .insert({ business_id: businessId, status: "open" })
        .select("*")
        .single();

      if (conv.error) return res.status(500).json({ step: "insert conversation", error: conv.error });
      convId = conv.data.id;
    }

    // Save user message
    const userMsg = await supabase
      .from("messages")
      .insert({
        conversation_id: convId,
        role: "user",
        content: message,
      })
      .select("*")
      .single();

    if (userMsg.error) return res.status(500).json({ step: "insert user message", error: userMsg.error });

    // Extract phone + update conversation if found
    const extractedPhone = extractKenyanPhoneToE164(message);
    let conversationUpdated = null;

    if (extractedPhone) {
      const upd = await supabase
        .from("conversations")
        .update({ customer_identifier: extractedPhone })
        .eq("id", convId)
        .select("*")
        .single();

      if (upd.error) return res.status(500).json({ step: "update conversation customer_identifier", error: upd.error });
      conversationUpdated = upd.data;
    }

    // Stub reply
    const reply = extractedPhone
      ? `Thanks—got your number as ${extractedPhone}. What can I help you with today?`
      : `Got it. (MVP mode for ${biz.data.name}.) What’s the best phone number to reach you?`;

    // Save assistant reply
    const assistantMsg = await supabase
      .from("messages")
      .insert({
        conversation_id: convId,
        role: "assistant",
        content: reply,
      })
      .select("*")
      .single();

    if (assistantMsg.error) return res.status(500).json({ step: "insert assistant message", error: assistantMsg.error });

    // Fetch ALL messages for the conversation (oldest -> newest)
    const allMsgs = await supabase
      .from("messages")
      .select("id,conversation_id,role,content,created_at")
      .eq("conversation_id", convId)
      .order("created_at", { ascending: true });

    if (allMsgs.error) return res.status(500).json({ step: "fetch all messages", error: allMsgs.error });

    return res.json({
      conversationId: convId,
      extractedPhone,
      conversationUpdated,
      messages: allMsgs.data,
    });
  } catch (err) {
    return res.status(500).json({ error: String(err) });
  }
});

app.listen(3000, () => console.log("Server running on http://localhost:3000"));