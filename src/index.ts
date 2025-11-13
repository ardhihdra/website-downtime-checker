import axios from 'axios';
import dotenv from 'dotenv';
import cron from 'node-cron';
import { Resend } from 'resend';
dotenv.config();

const resend = new Resend(process.env.RESEND_API_KEY || 're_xxxxxxxxx');

const web = process.env.WEB?.split(',') || [];

async function check(url: string) {
  const full = url.startsWith('http') ? url : `https://${url}`;
  try {
    const res = await axios.get(full, { timeout: 10000, validateStatus: () => true });
    console.log(`Checked ${full} - Status ${res.status}`);
    return { url: full, ok: res.status < 500, status: res.status };
  } catch (e: any) {
    console.error(`Checked ${full} - Error ${e?.message}`);
    const status = e?.response?.status;
    return { url: full, ok: false, status, error: e?.message };
  }
}

async function sendEmail(failed: { url: string; status?: number; error?: string }[]) {
  const to = process.env.ALERT_EMAIL?.split(',') || ['admin@example.com'];
  const subject = 'Website downtime detected';
  const itemsHtml = failed
    .map((f) => {
        const time = new Date().toISOString();
        console.log(`Failed ${f.url} - Status ${f.status} - Error ${f.error} - Time : ${time}`);
        return `<li>${f.url} - ${f.status ?? 'down'}${f.error ? ` - ${f.error}` : ''} - ${time}</li>`;
    })
    .join('');
  try {
    const data = await resend.emails.send({
      from: 'Report <onboarding@resend.dev>',
      to,
      subject,
      html: `<p>The following checks failed:</p><ul>${itemsHtml}</ul>`
    });
    console.log(`Email sent to ${to} with ${failed.length} failed checks`);
  } catch (err: any) {
    console.error(`Error sending email to ${to}: ${err?.message || err}`);
  }
}

async function run() {
  const results = await Promise.all(web.map((u) => check(u)));
  const failed = results.filter((r) => !r.ok);
  if (failed.length > 0) {
    await sendEmail(failed);
  }
}

(async () => {
  await run();
})()

cron.schedule('*/5 * * * *', async () => {
  console.log(`Cron run started at ${new Date().toISOString()}`);
  try {
    await run();
  } catch (err) {
    console.error(err);
  } finally {
    const next = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    console.log(`Cron will start again at ${next}`);
  }
});
console.log('Cron scheduled: will run every 5 minutes');
