function getClubStatus_(ss, currentReading, nextReading, today) {
  const config = getClubEstadoConfig_(ss);

  return {
    reading: buildClubReadingStatus_(currentReading, nextReading),
    topic: buildClubTopicStatus_(currentReading, today),
    survey: buildClubSurveyStatus_(config, today),
    notice: buildClubNoticeStatus_(config),
  };
}

function getClubEstadoConfig_(ss) {
  const sheet = ss.getSheetByName("ClubEstado");
  const config = {};

  if (!sheet) return config;

  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return config;

  values.slice(1).forEach((row) => {
    const key = safeString_(row[0]);
    const value = safeString_(row[1]);
    if (key) config[key] = value;
  });

  return config;
}

function buildClubReadingStatus_(currentReading, nextReading) {
  if (currentReading) {
    return {
      state: "current",
      title: "Lectura en curso",
      text: currentReading.titulo + " — " + currentReading.autor,
      date: currentReading.fecha_inicio || "",
    };
  }

  if (nextReading) {
    return {
      state: "next",
      title: "Sin lectura activa",
      text: "La próxima lectura será " + nextReading.titulo + " — " + nextReading.autor + ".",
      date: nextReading.fecha_inicio || "",
    };
  }

  return {
    state: "none",
    title: "Sin lectura activa",
    text: "Próximamente se anunciará una nueva lectura conjunta.",
    date: "",
  };
}

function buildClubTopicStatus_(currentReading, today) {
  if (!currentReading) {
    return {
      state: "none",
      title: "Sin topic activo",
      text: "El topic se abrirá cuando comience la próxima lectura conjunta.",
      closeDate: "",
    };
  }

  if (!currentReading.fecha_fin) {
    return {
      state: "open",
      title: "Topic abierto",
      text: "El topic permanecerá abierto durante la lectura.",
      closeDate: "",
    };
  }

  const endDate = parseSheetDate_(currentReading.fecha_fin);
  const closeDate = addDays_(endDate, 7);

  if (today <= closeDate) {
    return {
      state: "open",
      title: "Topic abierto",
      text: "Podrás comentar hasta una semana después de finalizar la lectura.",
      closeDate: formatSheetDate_(closeDate),
    };
  }

  return {
    state: "closed",
    title: "Topic cerrado",
    text: "El topic queda disponible solo para consulta.",
    closeDate: formatSheetDate_(closeDate),
  };
}

function buildClubSurveyStatus_(config, today) {
  const startRaw = safeString_(config.encuesta_fecha_inicio);
  const endRaw = safeString_(config.encuesta_fecha_fin);
  const url = safeString_(config.encuesta_url);
  const customText = safeString_(config.encuesta_texto);

  if (!startRaw && !endRaw) {
    return {
      state: "none",
      title: "Sin encuesta activa",
      text: customText || "La próxima encuesta se anunciará en Telegram.",
      url: url,
      startDate: "",
      endDate: "",
    };
  }

  const start = startRaw ? parseSheetDate_(startRaw) : null;
  const end = endRaw ? parseSheetDate_(endRaw) : null;

  if (start && today < start) {
    return {
      state: "upcoming",
      title: "Próxima encuesta pendiente",
      text: customText || "La encuesta para elegir la próxima lectura se anunciará próximamente.",
      url: url,
      startDate: formatSheetDate_(start),
      endDate: end ? formatSheetDate_(end) : "",
    };
  }

  if ((!start || today >= start) && (!end || today <= end)) {
    return {
      state: "open",
      title: "Encuesta abierta",
      text: customText || "Ya puedes votar la próxima lectura conjunta.",
      url: url,
      startDate: start ? formatSheetDate_(start) : "",
      endDate: end ? formatSheetDate_(end) : "",
    };
  }

  if (end && today > end) {
    return {
      state: "closed",
      title: "Encuesta cerrada",
      text: customText || "La encuesta ya ha finalizado.",
      url: url,
      startDate: start ? formatSheetDate_(start) : "",
      endDate: formatSheetDate_(end),
    };
  }

  return {
    state: "none",
    title: "Sin encuesta activa",
    text: customText || "La próxima encuesta se anunciará en Telegram.",
    url: url,
    startDate: "",
    endDate: "",
  };
}

function buildClubNoticeStatus_(config) {
  const visible = normalizeYesNo_(config.ultimo_aviso_visible);

  return {
    visible: visible,
    title: safeString_(config.ultimo_aviso_titulo),
    text: safeString_(config.ultimo_aviso_texto),
  };
}

function parseSheetDate_(value) {
  if (Object.prototype.toString.call(value) === "[object Date]") {
    const date = new Date(value);
    date.setHours(0, 0, 0, 0);
    return date;
  }

  const parts = safeString_(value).split("-");
  if (parts.length === 3) {
    const year = Number(parts[0]);
    const month = Number(parts[1]) - 1;
    const day = Number(parts[2]);
    const date = new Date(year, month, day);
    date.setHours(0, 0, 0, 0);
    return date;
  }

  const fallback = new Date(value);
  fallback.setHours(0, 0, 0, 0);
  return fallback;
}

function addDays_(date, days) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function formatSheetDate_(date) {
  return Utilities.formatDate(date, Session.getScriptTimeZone(), "yyyy-MM-dd");
}
