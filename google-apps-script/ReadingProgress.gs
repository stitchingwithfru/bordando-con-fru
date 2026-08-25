function handleReadingProgress_(ss, submittedAt, data) {
  const lecturaId = safeString_(data.lectura_id);
  const paginaActual = toNumber_(data.pagina_actual);
  const porcentajeActual = toNumber_(data.porcentaje_actual);
  const estado = safeString_(data.estado).toLowerCase();
  const nota = safeString_(data.nota);

  const validStates = ["leyendo", "pausado", "terminado", "abandonado"];

  if (!lecturaId) {
    return {
      ok: false,
      error: "Falta la lectura.",
    };
  }

  if (!validStates.includes(estado)) {
    return {
      ok: false,
      error: "Estado no válido.",
    };
  }

  const reading = findMyReadingById_(ss, lecturaId);

  if (!reading) {
    return {
      ok: false,
      error: "No se ha encontrado la lectura.",
    };
  }

  if (reading.formato === "fisico") {
    if (!paginaActual || paginaActual < 0) {
      return {
        ok: false,
        error: "Indica una página actual válida.",
      };
    }

    if (reading.paginas_totales && paginaActual > reading.paginas_totales) {
      return {
        ok: false,
        error: "La página actual no puede superar el total de páginas.",
      };
    }
  }

  if (reading.formato === "digital") {
    if (porcentajeActual < 0 || porcentajeActual > 100) {
      return {
        ok: false,
        error: "Indica un porcentaje entre 0 y 100.",
      };
    }
  }

  const sheet = getOrCreateSheet_(ss, "MisLecturasProgreso", [
    "fecha",
    "lectura_id",
    "pagina_actual",
    "porcentaje_actual",
    "estado",
    "nota",
  ]);

  sheet.appendRow([
    submittedAt,
    lecturaId,
    reading.formato === "fisico" ? paginaActual : "",
    reading.formato === "digital" ? porcentajeActual : "",
    estado,
    nota,
  ]);

  if (estado === "terminado" || estado === "abandonado") {
    updateMyReadingFinalState_(ss, lecturaId, estado, submittedAt);
  } else {
    updateMyReadingStateOnly_(ss, lecturaId, estado);
  }

  return {
    ok: true,
  };
}

function findMyReadingById_(ss, lecturaId) {
  const rows = getSheetObjects_(ss, "MisLecturas")
    .map((row) => normalizeMyReadingRow_(row))
    .filter((row) => row && row.id);

  return rows.find((row) => row.id === lecturaId) || null;
}

function updateMyReadingFinalState_(ss, lecturaId, estado, submittedAt) {
  const sheet = ss.getSheetByName("MisLecturas");
  if (!sheet) return;

  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return;

  const headers = values[0].map((header) => safeString_(header));
  const idCol = headers.indexOf("id");
  const estadoCol = headers.indexOf("estado");
  const fechaFinCol = headers.indexOf("fecha_fin");

  if (idCol === -1 || estadoCol === -1 || fechaFinCol === -1) return;

  for (let i = 1; i < values.length; i++) {
    if (safeString_(values[i][idCol]) === lecturaId) {
      sheet.getRange(i + 1, estadoCol + 1).setValue(estado);
      sheet.getRange(i + 1, fechaFinCol + 1).setValue(submittedAt);
      return;
    }
  }
}

function updateMyReadingStateOnly_(ss, lecturaId, estado) {
  const sheet = ss.getSheetByName("MisLecturas");
  if (!sheet) return;

  const values = sheet.getDataRange().getValues();
  if (values.length < 2) return;

  const headers = values[0].map((header) => safeString_(header));
  const idCol = headers.indexOf("id");
  const estadoCol = headers.indexOf("estado");

  if (idCol === -1 || estadoCol === -1) return;

  for (let i = 1; i < values.length; i++) {
    if (safeString_(values[i][idCol]) === lecturaId) {
      sheet.getRange(i + 1, estadoCol + 1).setValue(estado);
      return;
    }
  }
}
