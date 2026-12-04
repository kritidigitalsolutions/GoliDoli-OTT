const Category = require("../models/category.model");
const Movie = require("../models/movie.model");
const Series = require("../models/series.model");
const Microdrama = require("../models/microdrama.model");
const { getContentVisibilityFilter } = require("../utils/contentVisibility.helper");
const { applyComingSoonLock } = require("../utils/comingSoonLock.helper");

const CONTENT_SELECT = "title poster banner slug isPremium isPublished isHide isComingSoon releaseDate priority rating is18plus duration releaseYear";

// ========================================
// GET ACTIVE CATEGORIES WITH CURATED CONTENT (User-facing)
// ========================================
exports.getActiveCategories = async (req, res) => {
  try {
    const categories = await Category.find({ isActive: true })
      .select("_id name slug priority")
      .sort({ priority: 1, name: 1 })
      .lean();

    const data = categories.map(cat => ({
      _id: cat._id,
      name: cat.name,
      slug: cat.slug,
      priority: cat.priority
    }));

    return res.status(200).json({
      success: true,
      count: data.length,
      data: data,
      categories: data
    });
  } catch (error) {
    console.error("GET ACTIVE CATEGORIES ERROR:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

// ========================================
// GET CONTENT OF A PARTICULAR CATEGORY (by slug or _id)
// ========================================
exports.getCategoryContent = async (req, res) => {
  try {
    const { slug } = req.params;

    // Support lookup by slug or by _id
    const query = slug.match(/^[0-9a-fA-F]{24}$/)
      ? { _id: slug, isActive: true }
      : { slug, isActive: true };

    const category = await Category.findOne(query).lean();
    if (!category) {
      return res.status(404).json({ success: false, message: "Category not found" });
    }

    let contents = [];

    const visibilityFilter = getContentVisibilityFilter(req);

    // 1. Resolve any admin-curated content (pinned items at custom positions)
    let curatedList = [];
    const curatedIds = new Set();

    if (category.curatedContent && category.curatedContent.length > 0) {
      // Return curated (admin-selected) content in the saved order
      const movieIds = category.curatedContent.filter(i => i.contentType === "Movie").map(i => i.contentId);
      const seriesIds = category.curatedContent.filter(i => i.contentType === "Series").map(i => i.contentId);
      const microdramaIds = category.curatedContent.filter(i => i.contentType === "Microdrama").map(i => i.contentId);

      const [movies, series, microdramas] = await Promise.all([
        movieIds.length > 0 ? Movie.find({ _id: { $in: movieIds }, isPublished: true, ...visibilityFilter }).lean() : [],
        seriesIds.length > 0 ? Series.find({ _id: { $in: seriesIds }, isPublished: true, ...visibilityFilter }).lean() : [],
        microdramaIds.length > 0 ? Microdrama.find({ _id: { $in: microdramaIds }, isPublished: true, ...visibilityFilter }).lean() : []
      ]);

      const movieMap = new Map(movies.map(m => [m._id.toString(), { ...m, contentType: "Movie" }]));
      const seriesMap = new Map(series.map(s => [s._id.toString(), { ...s, contentType: "Series" }]));
      const microdramaMap = new Map(microdramas.map(d => [d._id.toString(), { ...d, contentType: "Microdrama" }]));

      curatedList = category.curatedContent
        .map((item, index) => {
          const idStr = item.contentId.toString();
          let contentData = null;
          if (item.contentType === "Movie") contentData = movieMap.get(idStr);
          else if (item.contentType === "Series") contentData = seriesMap.get(idStr);
          else if (item.contentType === "Microdrama") contentData = microdramaMap.get(idStr);

          if (contentData) {
            curatedIds.add(idStr);
            return { ...contentData, position: item.position || index + 1 };
          }
          return null;
        })
        .filter(Boolean);
    }

    // 2. Automatically fetch all other published content tagged with this category (case-insensitive & matching name, slug, or ID)
    const categoryRegex = new RegExp(`^${category.name}$|^${category.slug}$`, "i");
    const categoryFilter = {
      isPublished: true,
      ...visibilityFilter,
      $or: [
        { category: { $regex: categoryRegex } },
        { category: category._id.toString() },
        { category: category._id }
      ]
    };

    const [taggedMovies, taggedSeries, taggedMicrodramas] = await Promise.all([
      Movie.find(categoryFilter).lean(),
      Series.find(categoryFilter).lean(),
      Microdrama.find(categoryFilter).lean()
    ]);

    // 3. Filter out items that are already in curatedList to avoid duplicate cards
    const uncuratedTagged = [
      ...taggedMovies.map(m => ({ ...m, contentType: "Movie" })),
      ...taggedSeries.map(s => ({ ...s, contentType: "Series" })),
      ...taggedMicrodramas.map(d => ({ ...d, contentType: "Microdrama" }))
    ]
      .filter(item => !curatedIds.has(item._id.toString()))
      .sort((a, b) => (b.priority || 0) - (a.priority || 0) || new Date(b.createdAt) - new Date(a.createdAt));

    // 4. Merge: Curated items first, followed by all remaining tagged content
    contents = [...curatedList, ...uncuratedTagged].map((item, index) => ({
      ...applyComingSoonLock(item),
      position: index + 1
    }));

    return res.status(200).json({
      success: true,
      category: {
        _id: category._id,
        name: category.name,
        slug: category.slug
      },
      count: contents.length,
      data: contents
    });
  } catch (error) {
    console.error("GET CATEGORY CONTENT ERROR:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};