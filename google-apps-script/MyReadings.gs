function getMyReadings_(ss) {
  const readingRows = getSheetObjects_(ss, "MisLecturas")
    .filter((row) => normalizeYesNo_(row.visible) === true)
    .map((row) => normalizeMyReadingRow_(row))
    .filter((row) => row && row.id && row.titulo);

  const progressRows = getSheetObjects_(ss, "MisLecturasProgreso")
    .map((row) => normalizeMyReadingProgressRow_(row))
    .filter((row) => row && row.lectura_id);

  const latestProgressByReadingId = {};

  progressRows.forEach((progress) => {
    const readingId = progress.lectura_id;
    const currentLatest = latestProgressByReadingId[readingId];

    if (!currentLatest) {
      latestProgressByReadingId[readingId] = progress;
      return;
    }

    const currentDate = parseDateTime_(currentLatest.fecha);
    const newDate = parseDateTime_(progress.fecha);

    if (newDate > currentDate) {
      latestProgressByReadingId[readingId] = progress;
    }
  });

  return readingRows.map((reading) => {
    const latestProgress = latestProgressByReadingId[reading.id] || null;
    const progress = calculateMyReadingProgress_(reading, latestProgress);

    return {
      id: reading.id,
      titulo: reading.titulo,
      autor: reading.autor,
      portada_url: reading.portada_url,
      portada_local: reading.portada_local || "",
      goodreads_url: reading.goodreads_url,
      generos: reading.generos || "",
      formato: reading.formato,
      paginas_totales: reading.paginas_totales,
      fecha_inicio: reading.fecha_inicio,
      fecha_fin: reading.fecha_fin,
      estado: latestProgress && latestProgress.estado ? latestProgress.estado : reading.estado,
      pagina_actual: progress.pagina_actual,
      porcentaje_actual: progress.porcentaje_actual,
      progressPercent: progress.progressPercent,
      ultimo_progreso: latestProgress ? normalizeDateTimeString_(latestProgress.fecha) : "",
      nota: latestProgress ? latestProgress.nota : "",
    };
  });
}

function normalizeMyReadingRow_(row) {
  return {
    id: safeString_(row.id),
    titulo: safeString_(row.titulo),
    autor: safeString_(row.autor),
    portada_url: safeString_(row.portada_url),
    portada_local: safeString_(row.portada_local),
    goodreads_url: safeString_(row.goodreads_url),
    generos: safeString_(row.generos),
    formato: safeString_(row.formato).toLowerCase(),
    paginas_totales: toNumber_(row.paginas_totales),
    fecha_inicio: normalizeDateString_(row.fecha_inicio),
    fecha_fin: normalizeDateString_(row.fecha_fin),
    estado: safeString_(row.estado).toLowerCase(),
    visible: normalizeYesNo_(row.visible),
  };
}

function normalizeMyReadingProgressRow_(row) {
  return {
    fecha: row.fecha,
    lectura_id: safeString_(row.lectura_id),
    pagina_actual: toNumber_(row.pagina_actual),
    porcentaje_actual: toNumber_(row.porcentaje_actual),
    estado: safeString_(row.estado).toLowerCase(),
    nota: safeString_(row.nota),
  };
}

function calculateMyReadingProgress_(reading, latestProgress) {
  const estado = latestProgress && latestProgress.estado ? latestProgress.estado : reading.estado;

  if (estado === "terminado") {
    return {
      pagina_actual: reading.paginas_totales || 0,
      porcentaje_actual: 100,
      progressPercent: 100,
    };
  }

  if (estado === "abandonado") {
    return {
      pagina_actual: latestProgress ? latestProgress.pagina_actual : 0,
      porcentaje_actual: latestProgress ? latestProgress.porcentaje_actual : 0,
      progressPercent: latestProgress
        ? getProgressPercentByFormat_(reading, latestProgress)
        : 0,
    };
  }

  if (!latestProgress) {
    return {
      pagina_actual: 0,
      porcentaje_actual: 0,
      progressPercent: 0,
    };
  }

  return {
    pagina_actual: latestProgress.pagina_actual,
    porcentaje_actual: latestProgress.porcentaje_actual,
    progressPercent: getProgressPercentByFormat_(reading, latestProgress),
  };
}

function getProgressPercentByFormat_(reading, progress) {
  if (reading.formato === "fisico") {
    if (!reading.paginas_totales || reading.paginas_totales <= 0) return 0;

    const percent = Math.round((progress.pagina_actual / reading.paginas_totales) * 100);
    return clampPercent_(percent);
  }

  if (reading.formato === "digital") {
    return clampPercent_(progress.porcentaje_actual);
  }

  return 0;
}

function clampPercent_(value) {
  const numberValue = Number(value);

  if (!Number.isFinite(numberValue)) return 0;
  if (numberValue < 0) return 0;
  if (numberValue > 100) return 100;

  return Math.round(numberValue);
}

function toNumber_(value) {
  if (value === "" || value == null) return 0;

  const numberValue = Number(value);

  return Number.isFinite(numberValue) ? numberValue : 0;
}

function parseDateTime_(value) {
  if (Object.prototype.toString.call(value) === "[object Date]") {
    return value;
  }

  const parsed = new Date(value);

  if (isNaN(parsed.getTime())) {
    return new Date(0);
  }

  return parsed;
}

function normalizeDateTimeString_(value) {
  if (!value) return "";

  if (Object.prototype.toString.call(value) === "[object Date]") {
    return Utilities.formatDate(value, Session.getScriptTimeZone(), "yyyy-MM-dd HH:mm:ss");
  }

  return safeString_(value);
}
