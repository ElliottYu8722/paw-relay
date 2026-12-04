import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "com.pawrelay.vetcare",
  appName: "PawRelay",
  webDir: "out",
  ios: {
    contentInset: "automatic",
    scheme: "PawRelay",
  },
  android: {
    allowMixedContent: true,
  },
};

export default config;
