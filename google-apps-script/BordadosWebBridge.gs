const BORDADO_MONTH_SHEETS = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];

const BORDADO_WIPS_AUTO_COLUMNS = [
  "id",
  "slug",
  "titulo",
  "fecha_inicio",
  "fecha_fin",
  "cruces_anio",
  "cruces_previas",
  "cruces_acumuladas",
  "total_cruces",
  "progreso",
  "estado",
  "orden",
];

function actualizarBordadosWebDesdeConfig() {
  const webSs = SpreadsheetApp.openById(getRequiredProperty_("SPREADSHEET_ID"));
  const config = getBordadoConfig_(webSs);

  const sourceSs = SpreadsheetApp.openById(config.activeTrackingSpreadsheetId);

  const now = new Date();
  const year = config.activeYear || now.getFullYear();
  const monthIndex = now.getMonth();
  const monthNumber = monthIndex + 1;
  const monthName = BORDADO_MONTH_SHEETS[monthIndex];

  const monthData = extractBordadoMonthData_(
    sourceSs,
    monthName,
    year,
    monthNumber
  );

  const annualTotal = calculateBordadoAnnualTotal_(sourceSs);
  const summary = buildBordadoSummary_(
    monthData,
    annualTotal,
    year,
    monthNumber,
    monthName
  );

  writeBordadoResumen_(webSs, summary);
  writeBordadoMesActual_(webSs, monthData.rows);
  writeBordadoWipsFromSource_(sourceSs, webSs);

  console.log(
    "Datos de Mis bordados actualizados correctamente desde el Sistema de Seguimiento activo."
  );
}

function getBordadoConfig_(webSs) {
  const sheet = webSs.getSheetByName("BordadoConfig");

  if (!sheet) {
    throw new Error("No existe la pestaña BordadoConfig en el Sheet de la web.");
  }

  const values = sheet.getDataRange().getValues();
  const config = {};

  for (let i = 1; i < values.length; i++) {
    const key = String(values[i][0] || "").trim();
    const value = values[i][1];

    if (!key) continue;

    config[key] = value;
  }

  const activeTrackingSpreadsheetId = String(
    config.active_tracking_spreadsheet_id || ""
  ).trim();

  if (!activeTrackingSpreadsheetId) {
    throw new Error(
      "Falta active_tracking_spreadsheet_id en BordadoConfig."
    );
  }

  const activeYear = Number(config.active_year) || new Date().getFullYear();

  return {
    activeTrackingSpreadsheetId,
    activeYear,
  };
}

function extractBordadoMonthData_(sourceSs, monthName, year, monthNumber) {
  const sheet = sourceSs.getSheetByName(monthName);

  if (!sheet) {
    throw new Error(`No existe la pestaña mensual: ${monthName}`);
  }

  const values = sheet.getDataRange().getValues();

  const dayRowIndex = 4; // fila 5
  const firstProjectRowIndex = 5; // fila 6
  const projectColumnIndex = 0; // columna A

  const dayColumns = [];

  for (let col = 1; col < values[dayRowIndex].length; col++) {
    const day = values[dayRowIndex][col];

    if (typeof day === "number" && day >= 1 && day <= 31) {
      dayColumns.push({
        col,
        day,
      });
    }
  }

  const rawRows = [];

  for (let row = firstProjectRowIndex; row < values.length; row++) {
    const projectRaw = values[row][projectColumnIndex];

    if (!projectRaw || String(projectRaw).trim() === "") {
      continue;
    }

    const project = String(projectRaw).trim();

    if (isBordadoMonthlySummaryRow_(project)) {
      break;
    }

    for (const dayCol of dayColumns) {
      const stitchesRaw = values[row][dayCol.col];
      const stitches = parseBordadoNumber_(stitchesRaw);

      if (stitches > 0) {
        const date = new Date(year, monthNumber - 1, dayCol.day);

        rawRows.push({
          fecha: formatBordadoDate_(date),
          dia: dayCol.day,
          proyecto: project,
          cruces: stitches,
        });
      }
    }
  }

  const totalsByDate = {};

  rawRows.forEach((row) => {
    totalsByDate[row.fecha] = (totalsByDate[row.fecha] || 0) + row.cruces;
  });

  const orderByDate = {};

  const rows = rawRows
    .sort((a, b) => {
      if (a.fecha === b.fecha) {
        return a.proyecto.localeCompare(b.proyecto);
      }

      return a.fecha.localeCompare(b.fecha);
    })
    .map((row) => {
      orderByDate[row.fecha] = (orderByDate[row.fecha] || 0) + 1;

      return [
        row.fecha,
        row.dia,
        row.proyecto,
        row.cruces,
        totalsByDate[row.fecha],
        orderByDate[row.fecha],
        "Sí",
      ];
    });

  return {
    rows,
    rawRows,
    totalsByDate,
  };
}

function calculateBordadoAnnualTotal_(sourceSs) {
  let total = 0;

  BORDADO_MONTH_SHEETS.forEach((monthName) => {
    const sheet = sourceSs.getSheetByName(monthName);
    if (!sheet) return;

    const values = sheet.getDataRange().getValues();

    const dayRowIndex = 4;
    const firstProjectRowIndex = 5;
    const projectColumnIndex = 0;

    const dayColumns = [];

    for (let col = 1; col < values[dayRowIndex].length; col++) {
      const day = values[dayRowIndex][col];

      if (typeof day === "number" && day >= 1 && day <= 31) {
        dayColumns.push(col);
      }
    }

    for (let row = firstProjectRowIndex; row < values.length; row++) {
      const projectRaw = values[row][projectColumnIndex];

      if (!projectRaw || String(projectRaw).trim() === "") {
        continue;
      }

      const project = String(projectRaw).trim();

      if (isBordadoMonthlySummaryRow_(project)) {
        break;
      }

      dayColumns.forEach((col) => {
        total += parseBordadoNumber_(values[row][col]);
      });
    }
  });

  return total;
}

function buildBordadoSummary_(monthData, annualTotal, year, monthNumber, monthName) {
  const rawRows = monthData.rawRows;

  const totalMes = rawRows.reduce((sum, row) => sum + row.cruces, 0);
  const activeDays = Object.keys(monthData.totalsByDate).length;

  const totalsByProject = {};

  rawRows.forEach((row) => {
    totalsByProject[row.proyecto] =
      (totalsByProject[row.proyecto] || 0) + row.cruces;
  });

  let topProject = "";

  Object.keys(totalsByProject).forEach((project) => {
    if (!topProject || totalsByProject[project] > totalsByProject[topProject]) {
      topProject = project;
    }
  });

  return [
    [
      year,
      monthNumber,
      monthName.toLowerCase(),
      totalMes,
      annualTotal,
      activeDays,
      topProject,
      Utilities.formatDate(
        new Date(),
        Session.getScriptTimeZone(),
        "yyyy-MM-dd HH:mm:ss"
      ),
      "Sí",
    ],
  ];
}

function writeBordadoResumen_(webSs, rows) {
  const sheet = getBordadoRequiredSheet_(webSs, "BordadoResumen");

  clearBordadoBelowHeader_(sheet);

  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  }
}

function writeBordadoMesActual_(webSs, rows) {
  const sheet = getBordadoRequiredSheet_(webSs, "BordadoMesActual");

  clearBordadoBelowHeader_(sheet);

  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  }
}

function writeBordadoWipsFromSource_(sourceSs, webSs) {
  const sourceSheet = sourceSs.getSheetByName("WIPS");

  if (!sourceSheet) {
    throw new Error("No existe la pestaña WIPS en el Sistema de Seguimiento activo.");
  }

  const webSheet = getBordadoRequiredSheet_(webSs, "BordadoWIPS");

  const headers = webSheet
    .getRange(1, 1, 1, webSheet.getLastColumn())
    .getValues()[0]
    .map((header) => String(header).trim());

  const existingManualData = getExistingBordadoWipsManualData_(webSheet, headers);

  const sourceValues = sourceSheet.getDataRange().getValues();
  const outputRows = [];

  for (let i = 1; i < sourceValues.length; i++) {
    const [
      titulo,
      fechaInicio,
      fechaFin,
      crucesAnio,
      crucesPrevias,
      crucesAcumuladas,
      totalCruces,
      progreso,
      estado,
    ] = sourceValues[i];

    if (!titulo || String(titulo).trim() === "") {
      continue;
    }

    if (String(estado).trim().toLowerCase() !== "en curso") {
      continue;
    }

    const cleanTitle = String(titulo).trim();
    const slug = slugifyBordado_(cleanTitle);

    const autoValues = {
      id: slug,
      slug: slug,
      titulo: cleanTitle,
      fecha_inicio: formatBordadoCellDate_(fechaInicio),
      fecha_fin: formatBordadoCellDate_(fechaFin),
      cruces_anio: parseBordadoNumber_(crucesAnio),
      cruces_previas: parseBordadoNumber_(crucesPrevias),
      cruces_acumuladas: parseBordadoNumber_(crucesAcumuladas),
      total_cruces: parseBordadoNumber_(totalCruces),
      progreso: formatBordadoProgressForSheet_(progreso),
      estado: String(estado).trim(),
      orden: outputRows.length + 1,
    };

    const manualValues = existingManualData[slug] || {};

    const row = headers.map((header) => {
      if (Object.prototype.hasOwnProperty.call(autoValues, header)) {
        return autoValues[header];
      }

      if (header === "visible") {
        return manualValues.visible || "Sí";
      }

      return manualValues[header] || "";
    });

    outputRows.push(row);
  }

  clearBordadoBelowHeader_(webSheet);

  if (outputRows.length > 0) {
    webSheet
      .getRange(2, 1, outputRows.length, headers.length)
      .setValues(outputRows);
  }
}

function getExistingBordadoWipsManualData_(webSheet, headers) {
  const values = webSheet.getDataRange().getValues();

  if (values.length <= 1) {
    return {};
  }

  const slugIndex = headers.indexOf("slug");

  if (slugIndex === -1) {
    throw new Error("No se ha encontrado la columna slug en BordadoWIPS.");
  }

  const data = {};

  for (let i = 1; i < values.length; i++) {
    const row = values[i];
    const slug = String(row[slugIndex] || "").trim();

    if (!slug) {
      continue;
    }

    const manual = {};

    headers.forEach((header, index) => {
      if (!BORDADO_WIPS_AUTO_COLUMNS.includes(header)) {
        manual[header] = row[index];
      }
    });

    data[slug] = manual;
  }

  return data;
}

function getBordadoRequiredSheet_(ss, sheetName) {
  const sheet = ss.getSheetByName(sheetName);

  if (!sheet) {
    throw new Error(`No existe la pestaña ${sheetName}.`);
  }

  return sheet;
}

function clearBordadoBelowHeader_(sheet) {
  const lastRow = sheet.getLastRow();
  const lastColumn = sheet.getLastColumn();

  if (lastRow > 1) {
    sheet.getRange(2, 1, lastRow - 1, lastColumn).clearContent();
  }
}

function parseBordadoNumber_(value) {
  if (typeof value === "number") {
    return value;
  }

  if (typeof value === "string") {
    const normalized = value
      .replace(/\./g, "")
      .replace(",", ".")
      .replace("%", "")
      .trim();

    const number = Number(normalized);

    return isNaN(number) ? 0 : number;
  }

  return 0;
}

function formatBordadoDate_(date) {
  return Utilities.formatDate(date, Session.getScriptTimeZone(), "yyyy-MM-dd");
}

function formatBordadoCellDate_(value) {
  if (Object.prototype.toString.call(value) === "[object Date]") {
    return formatBordadoDate_(value);
  }

  if (!value) {
    return "";
  }

  return String(value);
}

function formatBordadoProgressForSheet_(value) {
  if (value == null || value === "") {
    return "";
  }

  if (typeof value === "number") {
    return Utilities.formatString("%.1f%%", value * 100).replace(".", ",");
  }

  const raw = String(value).trim();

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

function slugifyBordado_(text) {
  return String(text)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function isBordadoMonthlySummaryRow_(value) {
  const normalized = String(value)
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  return (
    normalized.startsWith("total dia") ||
    normalized.startsWith("total mes") ||
    normalized === "total"
  );
}
