// Lo único que hace es enseñar las notificaciones y abrir el panel al pulsarlas. No guarda páginas ni datos, ni toca lo que carga el panel.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("push", e => {
  let n = {}; try { n = e.data.json().notification; } catch { }
  e.waitUntil(self.registration.showNotification(n.title || "Tienes algo nuevo en el panel", { body: n.body || "", lang: "es", icon: "/app/192.png", badge: "/app/aviso.png", data: n.navigate || "/panel" }));
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  const u = new URL(e.notification.data, self.location.origin); if (u.origin !== self.location.origin) return;
  e.waitUntil((async () => {
    // Si el panel ya está abierto se usa esa ventana, salvo que haya un estudio o una factura a medias
    const l = await self.clients.matchAll({ type: "window", includeUncontrolled: true }), libre = l.find(c => /^\/panel(?!\/(estudio|facturas))/.test(new URL(c.url).pathname));
    try { if (libre) { await libre.focus(); if (await libre.navigate(u.href)) return; } } catch { }
    return self.clients.openWindow(u.href);
  })());
});
