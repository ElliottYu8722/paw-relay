/**
 * Global Feature Flags
 * Set NEXT_PUBLIC_DEMO_MODE="false" before production App Store / Google Play release
 * to completely hide the Demo menu, simulated quick-load scenarios, and reset controls.
 */
export const DEMO_MODE_ENABLED = process.env.NEXT_PUBLIC_DEMO_MODE !== "false";
