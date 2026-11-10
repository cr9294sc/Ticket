import { createApp } from "vue";
import App from "./App.vue";
import { vuetify } from "./plugins/vuetify";
import "./index.css";

const app = createApp(App);
app.use(vuetify);
app.mount("#app");
