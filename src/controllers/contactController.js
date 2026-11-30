function requiredText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

async function sendContactMessage(req, res, next) {
  const name = requiredText(req.body.name);
  const email = requiredText(req.body.email);
  const message = requiredText(req.body.message);

  if (!name || !email || !message) {
    return res.status(400).json({ error: 'Name, email, and message are required' });
  }
  if (!/^\S+@\S+\.\S+$/.test(email)) {
    return res.status(400).json({ error: 'A valid email address is required' });
  }
  if (name.length > 100 || email.length > 254 || message.length > 5000) {
    return res.status(400).json({ error: 'Contact form fields are too long' });
  }

  const { RESEND_API_KEY, RESEND_FROM_EMAIL, CONTACT_EMAIL } = process.env;
  if (!RESEND_API_KEY || !RESEND_FROM_EMAIL || !CONTACT_EMAIL) {
    return res.status(503).json({ error: 'Contact email service is not configured' });
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: RESEND_FROM_EMAIL,
        to: [CONTACT_EMAIL],
        reply_to: email,
        subject: `Contact form message from ${name}`,
        text: `Name: ${name}\nEmail: ${email}\n\n${message}`,
      }),
    });

    if (!response.ok) {
      return res.status(502).json({ error: 'Unable to send your message right now' });
    }

    return res.status(202).json({ message: 'Your message has been sent' });
  } catch (error) {
    return next(error);
  }
}

module.exports = { sendContactMessage };
