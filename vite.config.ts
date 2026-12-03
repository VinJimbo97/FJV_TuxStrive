import { defineConfig, loadEnv, type Plugin } from "vite";

/**
 * En desarrollo (`npm run dev`) sirve /api/ask con la misma lógica que la función de Vercel,
 * para probar la IA sin instalar ni iniciar sesión en la CLI de Vercel.
 * En producción, Vercel usa directamente api/ask.ts.
 */
function apiLocal(): Plugin {
  return {
    name: "coma-api-local",
    configureServer(server) {
      server.middlewares.use("/api/ask", async (req, res) => {
        const responderJSON = (status: number, datos: unknown) => {
          res.statusCode = status;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(JSON.stringify(datos));
        };
        if (req.method !== "POST") return responderJSON(405, { error: "Método no permitido" });
        let cuerpo = "";
        for await (const trozo of req) cuerpo += trozo;
        let datos: unknown = null;
        try {
          datos = JSON.parse(cuerpo || "{}");
        } catch {
          return responderJSON(400, { error: "JSON inválido" });
        }
        const modulo = (await server.ssrLoadModule("/api/ask.ts")) as typeof import("./api/ask");
        const r = await modulo.responder(datos);
        responderJSON(r.status, r.json);
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  // Solo variables GEMINI_*: quedan en el servidor, nunca se mandan al navegador
  // (Vite solo expone al navegador las que empiezan con VITE_).
  const env = loadEnv(mode, process.cwd(), "GEMINI_");
  for (const [clave, valor] of Object.entries(env)) process.env[clave] ??= valor;

  return {
    plugins: [apiLocal()],
    server: { host: true }, // permite abrirla desde el celular en la misma red wifi
  };
});
