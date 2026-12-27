// De la página compartida a la oferta dentro de la web. Los datos del cálculo viajan detrás de la almohadilla.
location.replace("/" + (/^#ver-[a-z0-9-]+$/.test(location.hash) ? location.hash : ""));
