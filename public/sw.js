// Home Screen apps before iOS 18.4 need this file to show a notification.
self.addEventListener("push", (event) => {
  const { title, body, navigate } = event.data.json().notification;
  event.waitUntil(self.registration.showNotification(title, { body, data: { navigate } }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow(event.notification.data.navigate));
});
