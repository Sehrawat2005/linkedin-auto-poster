// Curated hashtag pools, one per niche category (matches NICHE_CATEGORIES in
// discoverTopic.js). Each has a "broad" set (high-volume, high-competition -
// gets you into big feeds) and a "niche" set (lower-volume, more specific -
// easier to actually rank/get seen in). Giving the model real material to mix
// from, on top of the recent-hashtag avoid-list, is what actually varies the
// output instead of it free-associating the same 5-6 tags every time.
const HASHTAG_POOLS = {
  AWS: {
    broad: ["aws", "amazonwebservices", "cloudcomputing", "cloud"],
    niche: [
      "awslambda",
      "awscertified",
      "awscloudpractitioner",
      "cloudarchitecture",
      "infrastructureascode",
      "awscommunity",
      "cloudnative",
      "ec2",
    ],
  },
  "cloud computing": {
    broad: ["cloudcomputing", "cloud", "technology", "cloudinfrastructure"],
    niche: [
      "multicloud",
      "cloudmigration",
      "cloudnative",
      "cloudsecurity",
      "edgecomputing",
      "cloudarchitecture",
      "hybridcloud",
      "cloudstrategy",
    ],
  },
  "web development": {
    broad: ["webdevelopment", "webdev", "coding", "programming"],
    niche: [
      "frontenddevelopment",
      "backenddevelopment",
      "javascript",
      "fullstackdeveloper",
      "reactjs",
      "nodejs",
      "typescript",
      "webperformance",
    ],
  },
  "software engineering": {
    broad: ["softwareengineering", "softwaredevelopment", "programming", "technology"],
    niche: [
      "cleancode",
      "systemdesign",
      "softwarearchitecture",
      "engineeringculture",
      "codequality",
      "distributedsystems",
      "devlife",
      "techleadership",
    ],
  },
  "web security": {
    broad: ["cybersecurity", "websecurity", "infosec", "security"],
    niche: [
      "appsec",
      "pentesting",
      "zerotrust",
      "devsecops",
      "vulnerabilitymanagement",
      "ethicalhacking",
      "securitybestpractices",
      "threatdetection",
    ],
  },
  serverless: {
    broad: ["serverless", "cloudcomputing", "aws", "technology"],
    niche: [
      "serverlessarchitecture",
      "faas",
      "eventdriven",
      "awslambda",
      "microservices",
      "cloudnative",
      "serverlesscomputing",
      "apigateway",
    ],
  },
  "digital marketing": {
    broad: ["digitalmarketing", "marketing", "growth", "business"],
    niche: [
      "contentmarketing",
      "seo",
      "marketingstrategy",
      "b2bmarketing",
      "brandgrowth",
      "marketingtips",
      "growthmarketing",
      "socialmediamarketing",
    ],
  },
};

function formatPoolForPrompt(pools = HASHTAG_POOLS) {
  return Object.entries(pools)
    .map(
      ([category, { broad, niche }]) =>
        `${category}:\n  broad: ${broad.map((h) => `#${h}`).join(" ")}\n  niche: ${niche.map((h) => `#${h}`).join(" ")}`
    )
    .join("\n");
}

// For a discovery draft, the category is already assigned (forced rotation) -
// showing only its pool instead of all seven keeps the prompt focused.
function formatPoolForCategory(category) {
  const pool = HASHTAG_POOLS[category];
  return pool ? formatPoolForPrompt({ [category]: pool }) : formatPoolForPrompt();
}

module.exports = { HASHTAG_POOLS, formatPoolForPrompt, formatPoolForCategory };
