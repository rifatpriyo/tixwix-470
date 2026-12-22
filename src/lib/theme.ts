export type Theme = "dark" | "light";
/** Named for the switch in the navigation: lights up is the light theme. */
export const themeCookie = "tixwix-lights";
export const parseTheme = (value?: string): Theme =>
  value === "light" ? "light" : "dark";
/** Browser toolbar colours, matching --background in globals.css. */
export const themeColor = { dark: "#08120f", light: "#f8faf9" };
