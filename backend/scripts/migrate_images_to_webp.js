/**
 * Automated Migration Script: Convert Existing Images to WebP
 *
 * Usage:
 *   Dry run (inspect only, no changes):
 *     node backend/scripts/migrate_images_to_webp.js --dry-run
 *
 *   Execute live migration:
 *     node backend/scripts/migrate_images_to_webp.js --execute
 */

require("dotenv").config({ path: __dirname + "/../.env" });
const mongoose = require("mongoose");
const axios = require("axios");
const sharp = require("sharp");
const path = require("path");

// Models
const Movie = require("../models/movie.model");
const Series = require("../models/series.model");
const Episode = require("../models/episode.model");
const Microdrama = require("../models/microdrama.model");
const MicrodramaEpisode = require("../models/microdramaEpisode.model");
const AudioStory = require("../models/audioStory.model");
const AudioEpisode = require("../models/audioEpisode.model");
const IntroScreen = require("../models/introScreen.model");
const HomeBanner = require("../models/homeBanner.model");

// CDN helper
const { uploadBufferToBunny } = require("../cdn/bunnyCDN");

const isDryRun = !process.argv.includes("--execute");

// Helper: Check if URL points to a non-WebP image (jpg, jpeg, png, etc.)
const isLegacyImageUrl = (url) => {
  if (!url || typeof url !== "string") return false;
  const clean = url.split("?")[0].toLowerCase();
  return (
    clean.endsWith(".jpg") ||
    clean.endsWith(".jpeg") ||
    clean.endsWith(".png") ||
    clean.endsWith(".bmp")
  );
};

// Helper: Download image buffer, convert to WebP using sharp, and upload to Bunny
const convertAndUploadToBunny = async (originalUrl, targetFolder) => {
  try {
    // 1. Download original image
    const response = await axios.get(originalUrl, {
      responseType: "arraybuffer",
      timeout: 30000,
    });
    const inputBuffer = Buffer.from(response.data);

    // 2. Convert to WebP using sharp with 85% quality & capped max dimension of 1920
    const webpBuffer = await sharp(inputBuffer)
      .resize({ width: 1920, height: 1920, fit: "inside", withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();

    // 3. Determine clean filename
    const urlPath = originalUrl.split("?")[0];
    const originalFilename = path.basename(urlPath);
    const baseName = originalFilename.substring(0, originalFilename.lastIndexOf(".")) || `img-${Date.now()}`;
    const newFilename = `${baseName}-${Date.now().toString().slice(-4)}.webp`;
    const remotePath = `${targetFolder}/${newFilename}`;

    // 4. Upload to BunnyCDN
    const result = await uploadBufferToBunny({
      buffer: webpBuffer,
      remotePath,
      contentType: "image/webp",
    });

    const newSize = webpBuffer.length;
    const oldSize = inputBuffer.length;
    const savingPercent = oldSize > 0 ? Math.round(((oldSize - newSize) / oldSize) * 100) : 0;

    return {
      success: true,
      newUrl: result.url,
      oldSizeKB: (oldSize / 1024).toFixed(1),
      newSizeKB: (newSize / 1024).toFixed(1),
      savings: `${savingPercent}%`,
    };
  } catch (err) {
    return {
      success: false,
      error: err.message,
    };
  }
};

async function runMigration() {
  console.log("=================================================");
  console.log(` WebP Migration Script - Mode: ${isDryRun ? "DRY-RUN (Preview Only)" : "EXECUTE (Live Migration)"}`);
  console.log("=================================================\n");

  if (isDryRun) {
    console.log("ℹ️  Note: Running in DRY-RUN mode. No changes will be written to the database or CDN.");
    console.log("    To apply changes, run with: node backend/scripts/migrate_images_to_webp.js --execute\n");
  }

  const mongoUri = process.env.MONGO_URI;
  if (!mongoUri) {
    console.error("❌ MONGO_URI missing from environment variables.");
    process.exit(1);
  }

  await mongoose.connect(mongoUri);
  console.log("Connected to MongoDB successfully.\n");

  let totalFound = 0;
  let totalConverted = 0;
  let totalFailed = 0;

  // Task Processor for a Collection
  const processItems = async ({ model, name, targetFolder, fields, hasArrayField }) => {
    console.log(`\n🔍 Checking collection: [${name}]...`);
    const docs = await model.find().lean();
    let countInCollection = 0;

    for (const doc of docs) {
      const updates = {};
      let docModified = false;

      // Handle simple string fields (poster, banner, image, thumbnail)
      for (const field of fields) {
        const val = doc[field];
        if (isLegacyImageUrl(val)) {
          totalFound++;
          countInCollection++;
          console.log(`  -> Found ${name} [${doc.title || doc.name || doc._id}] - field: "${field}"`);
          console.log(`     Old URL: ${val}`);

          if (!isDryRun) {
            process.stdout.write(`     Converting to WebP & uploading... `);
            const res = await convertAndUploadToBunny(val, targetFolder);
            if (res.success) {
              console.log(`DONE! (${res.oldSizeKB} KB -> ${res.newSizeKB} KB, saved ${res.savings})`);
              console.log(`     New URL: ${res.newUrl}`);
              updates[field] = res.newUrl;
              docModified = true;
              totalConverted++;
            } else {
              console.log(`FAILED! (${res.error})`);
              totalFailed++;
            }
          }
        }
      }

      // Handle array fields (e.g. cast.image)
      if (hasArrayField && Array.isArray(doc[hasArrayField])) {
        const updatedArray = [...doc[hasArrayField]];
        let arrayModified = false;

        for (let i = 0; i < updatedArray.length; i++) {
          const item = updatedArray[i];
          if (item && isLegacyImageUrl(item.image)) {
            totalFound++;
            countInCollection++;
            console.log(`  -> Found ${name} [${doc.title || doc._id}] - cast: "${item.name || i}"`);
            console.log(`     Old URL: ${item.image}`);

            if (!isDryRun) {
              process.stdout.write(`     Converting to WebP & uploading... `);
              const res = await convertAndUploadToBunny(item.image, `${targetFolder}/cast`);
              if (res.success) {
                console.log(`DONE! (${res.oldSizeKB} KB -> ${res.newSizeKB} KB, saved ${res.savings})`);
                console.log(`     New URL: ${res.newUrl}`);
                updatedArray[i] = { ...item, image: res.newUrl };
                arrayModified = true;
                totalConverted++;
              } else {
                console.log(`FAILED! (${res.error})`);
                totalFailed++;
              }
            }
          }
        }

        if (arrayModified) {
          updates[hasArrayField] = updatedArray;
          docModified = true;
        }
      }

      // Apply updates to DB if not dry-run
      if (!isDryRun && docModified) {
        await model.findByIdAndUpdate(doc._id, { $set: updates });
      }
    }

    console.log(`  Summary for [${name}]: ${countInCollection} legacy images found.`);
  };

  // 1. Movies (posters, banners, cast)
  await processItems({
    model: Movie,
    name: "Movies",
    targetFolder: "movies",
    fields: ["poster", "banner"],
    hasArrayField: "cast",
  });

  // 2. Series (posters, banners, cast)
  await processItems({
    model: Series,
    name: "Series",
    targetFolder: "series",
    fields: ["poster", "banner"],
    hasArrayField: "cast",
  });

  // 3. Episodes (thumbnails)
  await processItems({
    model: Episode,
    name: "Episodes",
    targetFolder: "episodes/posters",
    fields: ["thumbnail"],
  });

  // 4. Microdramas / Short Dramas (posters, banners, cast)
  await processItems({
    model: Microdrama,
    name: "Microdramas",
    targetFolder: "shortdramas",
    fields: ["poster", "banner"],
    hasArrayField: "cast",
  });

  // 5. Microdrama Episodes (thumbnails)
  await processItems({
    model: MicrodramaEpisode,
    name: "Microdrama Episodes",
    targetFolder: "dramaepisodes/posters",
    fields: ["thumbnail"],
  });

  // 6. Audio Stories (covers, banners)
  await processItems({
    model: AudioStory,
    name: "Audio Stories",
    targetFolder: "audiostories/covers",
    fields: ["coverImage", "bannerImage"],
  });

  // 7. Audio Episodes (thumbnails)
  await processItems({
    model: AudioEpisode,
    name: "Audio Episodes",
    targetFolder: "audiostories/posters",
    fields: ["thumbnail"],
  });

  // 8. Intro Screens (images)
  await processItems({
    model: IntroScreen,
    name: "Intro Screens",
    targetFolder: "introscreens/banners",
    fields: ["image"],
  });

  // 9. Home Banners (custom images if any)
  await processItems({
    model: HomeBanner,
    name: "Home Banners",
    targetFolder: "movies/banners",
    fields: ["imageUrl", "mobileImageUrl"],
  });

  console.log("\n=================================================");
  console.log(" Migration Complete Summary");
  console.log("=================================================");
  console.log(` Total Legacy Images Found:   ${totalFound}`);
  if (!isDryRun) {
    console.log(` Successfully Converted & DB Updated: ${totalConverted}`);
    console.log(` Failed:                      ${totalFailed}`);
  } else {
    console.log(` Status:                      Dry Run Completed. No changes applied.`);
    console.log(` Next Step:                   Run with --execute to convert all ${totalFound} images to WebP.`);
  }
  console.log("=================================================\n");

  await mongoose.disconnect();
}

runMigration().catch((err) => {
  console.error("Migration encountered a fatal error:", err);
  process.exit(1);
});
