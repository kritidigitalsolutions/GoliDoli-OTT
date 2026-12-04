const Movie = require("../models/movie.model");
const Series = require("../models/series.model");
const Microdrama = require("../models/microdrama.model");
const AudioStory = require("../models/audioStory.model");

const updateUpcomingMicrodramas = async (now) => {
  const upcomingDramas = await Microdrama.find({
    isComingSoon: true,
    releaseDate: { $exists: true, $nin: ["", null] },
  })
    .select("_id releaseDate")
    .lean();

  const dueIds = upcomingDramas
    .filter((doc) => {
      const parsed = new Date(doc.releaseDate);
      return !Number.isNaN(parsed.getTime()) && parsed <= now;
    })
    .map((doc) => doc._id);

  if (dueIds.length > 0) {
    await Microdrama.updateMany(
      { _id: { $in: dueIds } },
      { $set: { isComingSoon: false } }
    );
  }
};

const updateUpcomingStatus = async (req, res, next) => {
  try {
    const now = new Date();
    await Promise.all([
      Movie.updateMany(
        { isComingSoon: true, releaseDate: { $lte: now } },
        { $set: { isComingSoon: false } }
      ),
      Series.updateMany(
        { isComingSoon: true, releaseDate: { $lte: now } },
        { $set: { isComingSoon: false } }
      ),
      updateUpcomingMicrodramas(now),
      // Auto-publish Scheduled Drafts or Coming Soon Stories when scheduleDate is reached
      AudioStory.updateMany(
        { scheduleDate: { $lte: now } },
        { $set: { isPublished: true, isComingSoon: false }, $unset: { scheduleDate: "" } }
      )
    ]);
    next();
  } catch (error) {
    console.error("Error updating upcoming content status:", error);
    next();
  }
};

module.exports = updateUpcomingStatus;
