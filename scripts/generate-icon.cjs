const fs = require("node:fs");
const path = require("node:path");
const pngToIco = require("png-to-ico");

async function main() {
  const pngPath = path.join(__dirname, "..", "build", "icon.png");
  const icoPath = path.join(__dirname, "..", "build", "icon.ico");

  if (!fs.existsSync(pngPath)) {
    throw new Error("Missing build/icon.png");
  }

  const ico = await pngToIco(pngPath);
  fs.writeFileSync(icoPath, ico);
  console.log("Generated build/icon.ico");
}

main().catch((error) => {
  console.error("Failed to generate Windows icon:", error);
  process.exitCode = 1;
});
