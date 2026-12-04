import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.pawrelay.vetcare",
  appName: "PawRelay 毛護接力",
  webDir: "public",
  server: {
    // Deploy Next.js to Vercel and set your production URL here for hybrid native APK/IPA
    url: process.env.CAPACITOR_SERVER_URL || "http://localhost:3000",
    cleartext: true,
  },
  ios: {
    contentInset: "automatic",
    scheme: "PawRelay",
  },
  android: {
    allowMixedContent: true,
  },
};

export default config;
