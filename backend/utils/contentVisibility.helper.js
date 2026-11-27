/**
 * Utility to build platform-aware content visibility filters.
 *
 * Requirements:
 * 1. Website (golidoli.com or any browser web client):
 *    - Never display 18+ content (strictly family-friendly).
 *    - Rule: { is18plus: { $ne: true } }
 *
 * 2. Mobile App (Flutter client):
 *    - Allowed to view 18+ content.
 *    - But if admin has toggled "isHide: true", hide that specific content from mobile app.
 *    - Rule: { isHide: { $ne: true } }
 */

function isWebsiteClient(req) {
  if (!req) return false;

  const origin = String(req.headers?.origin || "").toLowerCase();
  const referer = String(req.headers?.referer || "").toLowerCase();
  const platformHeader = String(req.headers?.["x-platform"] || "").toLowerCase();
  const platformQuery = String(req.query?.platform || "").toLowerCase();

  // Explicit platform override (if sent by client)
  if (platformHeader === "website" || platformHeader === "web" || platformQuery === "website" || platformQuery === "web") {
    return true;
  }
  if (platformHeader === "app" || platformHeader === "mobile" || platformQuery === "app" || platformQuery === "mobile") {
    return false;
  }

  // Detect browser origins (production website, admin website or localhost web apps)
  if (
    origin.includes("golidoli.com") ||
    referer.includes("golidoli.com") ||
    origin.includes("localhost") ||
    referer.includes("localhost")
  ) {
    return true;
  }

  // Default: mobile apps (Flutter) typically do not set web origin/referer
  return false;
}

/**
 * Returns the MongoDB query filter object to be spread into content queries.
 * @param {import('express').Request} req
 * @returns {object} Mongo filter fragment
 */
function getContentVisibilityFilter(req) {
  if (isWebsiteClient(req)) {
    // Website: Strictly exclude any content tagged as 18+
    return { is18plus: { $ne: true } };
  } else {
    // Mobile App: Allow 18+ content unless admin explicitly toggled isHide = true
    return { isHide: { $ne: true } };
  }
}

module.exports = {
  isWebsiteClient,
  getContentVisibilityFilter,
};
