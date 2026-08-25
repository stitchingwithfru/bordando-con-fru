function handleReadingProposal_(ss, submittedAt, data, ownerEmail) {
  const title = safeString_(data.title);
  const author = safeString_(data.author);
  const genre = safeString_(data.genre);
  const reason = safeString_(data.reason);

  if (!title || !author || !genre || !reason) {
    return {
      ok: false,
      error: "Faltan campos obligatorios.",
    };
  }

  const sheet = getOrCreateSheet_(ss, "PropuestasLectura", [
    "fecha",
    "titulo",
    "autor",
    "genero",
    "motivo",
  ]);

  sheet.appendRow([
    submittedAt,
    title,
    author,
    genre,
    reason,
  ]);

  sendOwnerReadingProposalEmail_(ownerEmail, {
    submittedAt: submittedAt,
    title: title,
    author: author,
    genre: genre,
    reason: reason,
  });

  return {
    ok: true,
  };
}

function sendOwnerReadingProposalEmail_(ownerEmail, proposal) {
  if (!ownerEmail) return;

  MailApp.sendEmail({
    to: ownerEmail,
    subject: "Nueva propuesta de lectura · Bordando con Fru",
    htmlBody: [
      "<p>Has recibido una nueva propuesta para el Club de Lectura.</p>",
      "<p><strong>Fecha:</strong> " + escapeHtml_(proposal.submittedAt || "") + "</p>",
      "<p><strong>Título:</strong> " + escapeHtml_(proposal.title || "") + "</p>",
      "<p><strong>Autor/a:</strong> " + escapeHtml_(proposal.author || "") + "</p>",
      "<p><strong>Género:</strong> " + escapeHtml_(proposal.genre || "") + "</p>",
      "<p><strong>Motivo:</strong><br>" + escapeHtml_(proposal.reason || "").replace(/\n/g, "<br>") + "</p>",
      "<p>La propuesta también ha quedado guardada en la hoja <strong>PropuestasLectura</strong>.</p>",
    ].join(""),
  });
}
