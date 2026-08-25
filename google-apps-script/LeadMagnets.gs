function handleLeadMagnet_(ss, submittedAt, data) {
  const sheet = ss.getSheetByName("Lead magnets");

  if (!sheet) {
    return {
      ok: false,
      error: 'No existe la hoja "Lead magnets".',
    };
  }

  sheet.appendRow([
    submittedAt || new Date(),
    data.name || "",
    data.email || "",
    data.resource || "",
    data.source || "",
    data.marketingAccepted ? "Sí" : "No",
    data.downloadUrl || "",
  ]);

  return {
    ok: true,
  };
}
