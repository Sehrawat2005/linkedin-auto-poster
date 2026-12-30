const { searchStories } = require("./hackerNews");
const { formatPoolForCategory } = require("./hashtagPool");

const GROQ_MODEL = "openai/gpt-oss-120b";

// The niche this bot posts in. Edit this list to change what it discovers topics about.
const NICHE_CATEGORIES = [
  { category: "AWS", query: "AWS" },
  { category: "cloud computing", query: "cloud computing" },
  { category: "web development", query: "web development" },
  { category: "software engineering", query: "software engineering" },
  { category: "web security", query: "web security" },
  { category: "serverless", query: "serverless" },
  { category: "digital marketing", query: "digital marketing" },
];

// requiredCategory restricts the search to just that one category's query -
// forced category rotation means every other category's candidates would be
// discarded anyway, so there's no point burning HN API calls fetching them.
async function fetchCandidates(windowSeconds, requiredCategory) {
  const all = [];
  const categories = requiredCategory
    ? NICHE_CATEGORIES.filter((c) => c.category === requiredCategory)
    : NICHE_CATEGORIES;
  for (const { category, query } of categories) {
    try {
      const hits = await searchStories(query, { windowSeconds, hitsPerPage: 6 });
      for (const hit of hits) all.push({ ...hit, category });
    } catch (err) {
      console.warn(`Hacker News search failed for "${category}" (continuing): ${err.message}`);
    }
  }

  const seen = new Set();
  return all.filter((c) => {
    if (seen.has(c.objectID)) return false;
    seen.add(c.objectID);
    return true;
  });
}

// Finds real, recent, not-already-used candidates for the assigned category. Widens
// the time window if nothing turns up in the last week - the caller falls back to a
// self-proposed topic if this still comes back empty (common for thin categories
// like serverless/digital marketing, which often have zero recent HN coverage).
async function discoverCandidates(usedObjectIds = [], requiredCategory) {
  let candidates = (await fetchCandidates(7 * 24 * 3600, requiredCategory)).filter(
    (c) => !usedObjectIds.includes(c.objectID)
  );
  if (candidates.length === 0) {
    candidates = (await fetchCandidates(30 * 24 * 3600, requiredCategory)).filter(
      (c) => !usedObjectIds.includes(c.objectID)
    );
  }
  return candidates;
}

function extractJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw new Error(`Could not parse JSON from model output: ${text}`);
  }
}

async function generateDiscoveredPost({ candidates, usedTopics = [], usedHashtags = [], groqKey, requiredCategory }) {
  const hasCandidates = candidates.length > 0;
  const candidateList = candidates
    .slice(0, 12)
    .map((c, i) => `${i + 1}. [${c.category}] ${c.title}`)
    .join("\n");

  const avoidBlock = usedTopics.length
    ? `\n\nDo not repeat or closely resemble any of these topics already covered recently:\n${usedTopics
        .slice(-15)
        .map((t) => `- ${t}`)
        .join("\n")}`
    : "";

  const hashtagAvoidBlock = usedHashtags.length
    ? `\n\nYou've used these hashtags recently - don't just default to the same 5-6 again. Pick a genuinely different mix this time (a couple of repeats are fine if they're truly the best fit, but vary it):\n${[
        ...new Set(usedHashtags),
      ]
        .slice(-25)
        .join(" ")}`
    : "";

  const hashtagPoolBlock = `\n\nHashtag pool for this category (broad = high-traffic, niche = more specific/less competition):\n${formatPoolForCategory(requiredCategory)}`;

  // Category is assigned by the caller's rotation, not chosen by the model - left
  // to free choice, the model (and the HN candidate pool) kept gravitating back to
  // AWS since it's the category with the most consistently newsy material, starving
  // the other six categories out almost entirely.
  const pickInstruction = hasCandidates
    ? `Here are real, recent "${requiredCategory}" headlines:\n${candidateList}\n\nPick exactly ONE that would make the most interesting, specific LinkedIn post for a technical/marketing audience - something people would actually want to discuss, not generic. Use it as the real-world basis for your post: give your own take, analysis, or practical takeaway. Don't just restate the headline.`
    : `No fresh "${requiredCategory}" headlines were found right now. Instead, come up with ONE specific, non-generic topic in this exact category yourself - a practical tip, a common mistake, or a short checklist item. Avoid generic motivational topics, and don't drift into a different category just because it has more news right now.`;

  const prompt = `You write LinkedIn posts for someone whose niche is: software development, website development, AWS, cloud computing, and digital marketing services.

Your assigned category for this specific post is: "${requiredCategory}". The post must be about this category - do not substitute a different one even if it has more interesting material available right now.

${pickInstruction}${avoidBlock}${hashtagPoolBlock}${hashtagAvoidBlock}

Respond with ONLY a JSON object (no markdown fences, no extra commentary) with exactly these keys:
{
  "topic": "a short description of the specific topic/angle you chose",
  "sourceIndex": the integer number from the list above you chose, or null if you came up with your own topic,
  "post": "the full LinkedIn post text"
}

The "post" value must follow this structure:
- Line 1: a short, punchy hook (under 12 words) that makes someone stop scrolling - a bold claim, a surprising detail, or a direct question. No generic openers like "In today's world". Wrap the whole hook in double asterisks, e.g. **Your hook here** - this is a special marker our system converts to real bold text, it is not markdown.
- Blank line after the hook.
- Body: 3-5 points, each its own short paragraph (1-2 sentences, short lines), each starting with a plain hyphen "-" (ASCII character, not an arrow or bullet symbol). Wrap 3-5 of the single most important words or short phrases across the body (a number, a product/tool name, the key insight) in double asterisks the same way, e.g. **this one thing**. Be selective - never wrap a whole sentence, only the words that matter most.
- Blank line between every paragraph - lots of white space, nothing longer than 2 sentences in a row.
- Closing line: one short line with a clear takeaway or a genuine question to invite comments.
- Blank line, then 5-6 lowercase hashtags on their own line. Draw them primarily from the hashtag pool above, for whichever category your post falls under (blend two categories' pools if the topic genuinely spans both) - pick 2-3 from "broad" and 2-3 from "niche". You may swap in at most one highly specific hashtag outside the pool if it's a perfect fit for this exact topic. Vary your picks across posts instead of defaulting to the same set every time.
- Sound like a real person who knows this space, not a corporate press release. First person where natural, conversational, no buzzwords like "synergy", "leverage", "unlock", "game-changer".
- 180-280 words total, excluding hashtags. Use the extra room for a real example, a concrete number, or a bit more depth on each point - don't just pad with filler.
- Plain text only otherwise - no other markdown, no headers. Never use double asterisks anywhere except the bold hook/keywords described above (not around hashtags, not elsewhere).`;

  // The model occasionally fails to produce valid JSON on a given attempt
  // (Groq rejects it with json_validate_failed) - this is a one-off generation
  // hiccup, not a real error, so retry once with a fresh generation before giving up.
  let parsed;
  let lastErr;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${groqKey}`,
        },
        body: JSON.stringify({
          model: GROQ_MODEL,
          messages: [{ role: "user", content: prompt }],
          response_format: { type: "json_object" },
          // gpt-oss models spend tokens on hidden reasoning before the visible
          // answer - at the default "medium" effort that can eat the whole budget
          // before the model even starts the JSON, which Groq reports as
          // json_validate_failed ("max completion tokens reached"). Lowering
          // effort and raising the ceiling leaves enough room for the full post.
          reasoning_effort: "low",
          max_completion_tokens: 3000,
        }),
      });

      if (!res.ok) {
        const body = await res.text();
        throw new Error(`Groq API error ${res.status}: ${body}`);
      }

      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error(`Groq returned no content: ${JSON.stringify(data)}`);
      }

      parsed = extractJson(content);
      break;
    } catch (err) {
      lastErr = err;
      console.warn(`Generation attempt ${attempt}/2 failed: ${err.message}`);
    }
  }
  if (!parsed) throw lastErr;
  const chosen = parsed.sourceIndex && candidates[parsed.sourceIndex - 1] ? candidates[parsed.sourceIndex - 1] : null;

  return {
    topic: parsed.topic,
    category: requiredCategory,
    sourceTitle: chosen ? chosen.title : null,
    sourceUrl: chosen ? chosen.url : null,
    sourceObjectId: chosen ? chosen.objectID : null,
    postText: parsed.post,
  };
}

module.exports = { NICHE_CATEGORIES, discoverCandidates, generateDiscoveredPost };
