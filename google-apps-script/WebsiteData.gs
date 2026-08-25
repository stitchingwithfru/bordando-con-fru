function doGet(e) {
  const mode = String((e && e.parameter && e.parameter.mode) || "");

  if (mode === "website-data") {
    return ContentService
      .createTextOutput(JSON.stringify(buildWebsiteData_()))
      .setMimeType(ContentService.MimeType.JSON);
  }

  return ContentService
    .createTextOutput(JSON.stringify({ ok: true }))
    .setMimeType(ContentService.MimeType.JSON);
}

function buildWebsiteData_() {
  const ss = SpreadsheetApp.openById(getRequiredProperty_("SPREADSHEET_ID"));
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const clubRows = getSheetObjects_(ss, "ClubLectura")
    .filter((row) => normalizeYesNo_(row.visible) === true)
    .map((row) => normalizeReadingRow_(row))
    .filter((row) => row && row.id && row.titulo);

  const newsRows = getSheetObjects_(ss, "NovedadesProductos")
    .filter((row) => normalizeYesNo_(row.visible) === true)
    .map((row) => normalizeProductNewsRow_(row))
    .filter((row) => row && row.id && row.titulo);

  clubRows.sort((a, b) => new Date(a.fecha_inicio) - new Date(b.fecha_inicio));
  newsRows.sort((a, b) => new Date(b.fecha) - new Date(a.fecha));

  let currentReading = null;
  let nextReading = null;
  const currentReadings = [];
  const previousReadings = [];

  clubRows.forEach((row) => {
    const start = new Date(row.fecha_inicio);
    const end = new Date(row.fecha_fin);
    start.setHours(0, 0, 0, 0);
    end.setHours(23, 59, 59, 999);

    if (today >= start && today <= end) {
      currentReadings.push(row);
      return;
    }

    if (today < start) {
      if (!nextReading || new Date(row.fecha_inicio) < new Date(nextReading.fecha_inicio)) {
        nextReading = row;
      }
      return;
    }

    if (today > end) {
      previousReadings.push(row);
    }
  });

  currentReading = currentReadings.length > 0 ? currentReadings[0] : null;

  previousReadings.sort((a, b) => new Date(b.fecha_fin) - new Date(a.fecha_fin));

  const currentIds = currentReadings.map((reading) => reading.id);
  const currentId = currentReading ? currentReading.id : "";
  const nextId = nextReading ? nextReading.id : "";

  const recommendedReadings = clubRows.filter((row) => {
    if (row.recomendada !== true) return false;
    if (currentIds.includes(row.id)) return false;
    if (row.id === nextId) return false;
    return !previousReadings.some((item) => item.id === row.id);
  });

  const myReadings = getMyReadings_(ss);
  const readingChallenge = getReadingChallenge_(ss, myReadings);

  return {
    currentReading: currentReading,
    currentReadings: currentReadings,
    nextReading: nextReading,
    previousReadings: previousReadings,
    recommendedReadings: recommendedReadings,
    productNews: newsRows.slice(0, 6),
    clubStatus: getClubStatus_(ss, currentReading, nextReading, today),
    myReadings: myReadings,
    readingChallenge: readingChallenge,
    bordadoResumen: getBordadoResumen_(ss),
    bordadoMesActual: getBordadoMesActual_(ss),
    bordadoWips: getBordadoWips_(ss),
    sals: getSals_(ss),
    salDisenos: getSalDisenos_(ss),
  };
}

function normalizeReadingRow_(row) {
  return {
    id: safeString_(row.id),
    titulo: safeString_(row.titulo),
    autor: safeString_(row.autor),
    sinopsis: safeString_(row.sinopsis),
    generos: safeString_(row.generos),
    goodreads_url: safeString_(row.goodreads_url),
    portada_url: safeString_(row.portada_url),
    portada_local: safeString_(row.portada_local),
    portada_large: safeString_(row.portada_large),
    fecha_inicio: normalizeDateString_(row.fecha_inicio),
    fecha_fin: normalizeDateString_(row.fecha_fin),
    recomendada: normalizeYesNo_(row.recomendada),
  };
}

function normalizeProductNewsRow_(row) {
  return {
    id: safeString_(row.id),
    titulo: safeString_(row.titulo),
    texto: safeString_(row.texto),
    url: safeString_(row.url),
    fecha: normalizeDateString_(row.fecha),
    tipo: safeString_(row.tipo),
  };
}

function getSheetObjects_(ss, sheetName) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) return [];

  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return [];

  const headers = values[0].map((header) => safeString_(header));
  return values.slice(1).map((row) => {
    const obj = {};
    headers.forEach((header, index) => {
      obj[header] = row[index];
    });
    return obj;
  });
}

function normalizeDateString_(value) {
  if (!value) return "";
  if (Object.prototype.toString.call(value) === "[object Date]") {
    return Utilities.formatDate(value, Session.getScriptTimeZone(), "yyyy-MM-dd");
  }
  return safeString_(value);
}

function normalizeYesNo_(value) {
  const normalized = safeString_(value).toUpperCase();
  return normalized === "SI";
}

function safeString_(value) {
  return value == null ? "" : String(value).trim();
}

function getRequiredProperty_(name) {
  const value = PropertiesService.getScriptProperties().getProperty(name);
  if (!value) {
    throw new Error("Falta la propiedad obligatoria: " + name);
  }
  return value;
}

function getConfigValue_(ss, key, fallback) {
  const sheet = ss.getSheetByName("ClubLecturaConfig");
  if (!sheet) return fallback;

  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return fallback;

  const rows = values.slice(1);

  for (let i = 0; i < rows.length; i++) {
    const rowKey = safeString_(rows[i][0]);
    const rowValue = rows[i][1];

    if (rowKey === key) {
      if (rowValue === "" || rowValue == null) return fallback;
      return rowValue;
    }
  }

  return fallback;
}

function getReadingChallenge_(ss, myReadings) {
  const yearFromConfig = Number(
    getConfigValue_(ss, "reading_challenge_year", new Date().getFullYear())
  );

  const goalFromConfig = Number(
    getConfigValue_(ss, "reading_challenge_goal", 0)
  );

  const year = Number.isFinite(yearFromConfig) && yearFromConfig > 0
    ? yearFromConfig
    : new Date().getFullYear();

  const goal = Number.isFinite(goalFromConfig) && goalFromConfig > 0
    ? goalFromConfig
    : 0;

  const completed = myReadings.filter((reading) => {
    const estado = safeString_(reading.estado).toLowerCase();
    const finishYear = safeString_(reading.fecha_fin).slice(0, 4);

    return estado === "terminado" && finishYear === String(year);
  }).length;

  const progressPercent = goal > 0
    ? Math.min(100, Math.round((completed / goal) * 100))
    : 0;

  return {
    year: year,
    goal: goal,
    completed: completed,
    progressPercent: progressPercent,
  };
}

function getBordadoResumen_(ss) {
  const rows = getSheetObjects_(ss, "BordadoResumen")
    .filter((row) => normalizeVisible_(row.visible) === true)
    .map((row) => ({
      anio: toNumber_(row.anio),
      mes: toNumber_(row.mes),
      mes_nombre: safeString_(row.mes_nombre),
      total_mes: toNumber_(row.total_mes),
      total_anual: toNumber_(row.total_anual),
      dias_activos_mes: toNumber_(row.dias_activos_mes),
      proyecto_mas_trabajado_mes: safeString_(row.proyecto_mas_trabajado_mes),
      ultima_actualizacion: normalizeDateTimeString_(row.ultima_actualizacion),
      visible: safeString_(row.visible),
    }));

  return rows.length > 0 ? rows[0] : null;
}

function getBordadoMesActual_(ss) {
  return getSheetObjects_(ss, "BordadoMesActual")
    .filter((row) => normalizeVisible_(row.visible) === true)
    .map((row) => ({
      fecha: normalizeDateString_(row.fecha),
      dia: toNumber_(row.dia),
      proyecto: safeString_(row.proyecto),
      cruces: toNumber_(row.cruces),
      total_dia: toNumber_(row.total_dia),
      orden: toNumber_(row.orden),
      visible: safeString_(row.visible),
    }))
    .sort((a, b) => {
      if (a.fecha === b.fecha) {
        return a.orden - b.orden;
      }

      return a.fecha.localeCompare(b.fecha);
    });
}

function getBordadoWips_(ss) {
  return getSheetObjects_(ss, "BordadoWIPS")
    .filter((row) => normalizeVisible_(row.visible) === true)
    .map((row) => ({
      id: safeString_(row.id),
      slug: safeString_(row.slug),
      titulo: safeString_(row.titulo),
      fecha_inicio: normalizeDateString_(row.fecha_inicio),
      fecha_fin: normalizeDateString_(row.fecha_fin),
      cruces_anio: toNumber_(row.cruces_anio),
      cruces_previas: toNumber_(row.cruces_previas),
      cruces_acumuladas: toNumber_(row.cruces_acumuladas),
      total_cruces: toNumber_(row.total_cruces),
      progreso: formatBordadoProgress_(row.progreso),
      estado: safeString_(row.estado),
      imagen_url: safeString_(row.imagen_url),
      notas: safeString_(row.notas),
      visible: safeString_(row.visible),
      orden: toNumber_(row.orden),
    }))
    .filter((row) => row.id && row.titulo)
    .sort((a, b) => a.orden - b.orden);
}

function toNumber_(value) {
  if (typeof value === "number") {
    return value;
  }

  if (value == null || value === "") {
    return 0;
  }

  const normalized = String(value)
    .trim()
    .replace(/\./g, "")
    .replace(",", ".")
    .replace("%", "");

  const number = Number(normalized);

  return Number.isFinite(number) ? number : 0;
}

function normalizeVisible_(value) {
  const normalized = safeString_(value)
    .toUpperCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  return (
    normalized === "SI" ||
    normalized === "TRUE" ||
    normalized === "VERDADERO" ||
    normalized === "YES" ||
    normalized === "1"
  );
}

function normalizeDateTimeString_(value) {
  if (!value) return "";

  if (Object.prototype.toString.call(value) === "[object Date]") {
    return Utilities.formatDate(
      value,
      Session.getScriptTimeZone(),
      "yyyy-MM-dd HH:mm:ss"
    );
  }

  return safeString_(value);
}

function formatBordadoProgress_(value) {
  if (value == null || value === "") {
    return "";
  }

  if (typeof value === "number") {
    return Utilities.formatString("%.1f%%", value * 100).replace(".", ",");
  }

  const raw = safeString_(value);

  if (raw.includes("%")) {
    return raw;
  }

  const normalized = raw.replace(",", ".");
  const number = Number(normalized);

  if (!Number.isFinite(number)) {
    return raw;
  }

  if (number <= 1) {
    return Utilities.formatString("%.1f%%", number * 100).replace(".", ",");
  }

  return Utilities.formatString("%.1f%%", number).replace(".", ",");
}

function getSals_(ss) {
  const sheet = ss.getSheetByName("SALS");

  if (!sheet) {
    return [];
  }

  const rows = readObjects_(sheet);

  return rows
    .filter((row) => normalizeVisible_(row.visible))
    .map((row) => ({
      id: safeString_(row.id),
      slug: safeString_(row.slug),
      titulo: safeString_(row.titulo),
      estado: safeString_(row.estado),
      fecha_inicio: normalizeDateTimeString_(row.fecha_inicio),
      fecha_fin: normalizeDateTimeString_(row.fecha_fin),
      descripcion_corta: safeString_(row.descripcion_corta),
      descripcion_larga: safeString_(row.descripcion_larga),
      tipo: safeString_(row.tipo),
      whatsapp_url: safeString_(row.whatsapp_url),
      imagen_principal_url: safeString_(row.imagen_principal_url),
      visible: safeString_(row.visible),
      orden: toNumber_(row.orden),
    }))
    .sort((a, b) => a.orden - b.orden);
}

function getSalDisenos_(ss) {
  const sheet = ss.getSheetByName("SALS_Disenos");

  if (!sheet) {
    return [];
  }

  const rows = readObjects_(sheet);

  return rows
    .filter((row) => normalizeVisible_(row.visible))
    .map((row) => ({
      id: safeString_(row.id),
      sal_id: safeString_(row.sal_id),
      titulo: safeString_(row.titulo),
      descripcion: safeString_(row.descripcion),
      imagen_url: safeString_(row.imagen_url),
      enlace_compra: safeString_(row.enlace_compra),
      count_info: safeString_(row.count_info),
      visible: safeString_(row.visible),
      orden: toNumber_(row.orden),
    }))
    .sort((a, b) => a.orden - b.orden);
}

function readObjects_(sheet) {
  const values = sheet.getDataRange().getValues();

  if (values.length < 2) {
    return [];
  }

  const headers = values[0].map((header) =>
    String(header || "").trim()
  );

  return values.slice(1).map((row) => {
    const object = {};

    headers.forEach((header, index) => {
      if (header) {
        object[header] = row[index];
      }
    });

    return object;
  });
}
