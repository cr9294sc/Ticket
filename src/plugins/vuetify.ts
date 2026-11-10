import "vuetify/styles";
import "@mdi/font/css/materialdesignicons.css";
import { createVuetify } from "vuetify";
import * as components from "vuetify/components";
import * as directives from "vuetify/directives";

const isDarkDefault =
  typeof localStorage !== "undefined" &&
  localStorage.getItem("theme-mode") === "dark";

export const vuetify = createVuetify({
  components,
  directives,
  theme: {
    defaultTheme: isDarkDefault ? "dark" : "light",
    themes: {
      light: {
        dark: false,
        colors: {
          primary: "#0284C7",
          secondary: "#EA580C",
          surface: "#FFFFFF",
          background: "#F8FAFC",
          "surface-variant": "#F1F5F9",
          "on-surface": "#0F172A",
          "on-background": "#0F172A",
        },
      },
      dark: {
        dark: true,
        colors: {
          primary: "#38BDF8",
          secondary: "#FB923C",
          surface: "#1E293B",
          background: "#0F172A",
          "surface-variant": "#334155",
          "on-surface": "#F8FAFC",
          "on-background": "#F8FAFC",
        },
      },
    },
  },
});
