import { describe, expect, it } from 'vitest';
import { decodeBase64, decodeQuotedPrintable, decodeWords, emailText, htmlToText, looksLikeEml, parseEml, readDate } from '../eml';

/** Saved emails use CRLF line endings. */
const crlf = (s: string) => s.replace(/\n/g, '\r\n');
const b64 = (s: string) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));

const HEADERS = `From: "Marco Rossi" <marco@cafe.example>
To: Priya <priya@student.example>
Subject: Can you cover Saturday?
Date: Fri, 27 Nov 2026 09:14:00 -0700 (MST)
Message-ID: <abc@cafe.example>
MIME-Version: 1.0`;

describe('reading a saved email (.eml)', () => {
  it('reads a plain message: subject, sender name (no address), Date as UTC, and the body', () => {
    const parsed = parseEml(crlf(`${HEADERS}\nContent-Type: text/plain; charset="utf-8"\n\nHi Priya,\nCould you cover Saturday from 10 am to 2 pm?\n\nThanks,\nMarco\n`));
    expect(parsed).toEqual({
      subject: 'Can you cover Saturday?',
      from: 'Marco Rossi',
      sentAt: '2026-11-27T16:14:00Z',
      body: 'Hi Priya,\nCould you cover Saturday from 10 am to 2 pm?\n\nThanks,\nMarco',
    });
    expect(emailText(parsed)).toBe('Subject: Can you cover Saturday?\nFrom: Marco Rossi\n\nHi Priya,\nCould you cover Saturday from 10 am to 2 pm?\n\nThanks,\nMarco');
  });

  it('prefers the text/plain part of a multipart message, and skips attachments', () => {
    const eml = `${HEADERS}
Content-Type: multipart/mixed; boundary="outer"

This is a multi-part message in MIME format.
--outer
Content-Type: multipart/alternative; boundary=inner

--inner
Content-Type: text/plain; charset=utf-8

The quiz moved to Thursday.
--inner
Content-Type: text/html; charset=utf-8

<p>The <b>quiz</b> moved to Thursday.</p>
--inner--
--outer
Content-Type: text/plain; name="notes.txt"
Content-Disposition: attachment; filename="notes.txt"

Attachment text that is not the message.
--outer--
`;
    expect(parseEml(crlf(eml)).body).toBe('The quiz moved to Thursday.');
  });

  it('decodes quoted-printable parts, including soft line breaks and other character sets', () => {
    const eml = `${HEADERS}\nContent-Type: text/plain; charset=utf-8\nContent-Transfer-Encoding: quoted-printable\n\nCaf=C3=A9 shift on Saturday from 10 am =\nto 2 pm. A=3DB\n`;
    expect(parseEml(crlf(eml)).body).toBe('Café shift on Saturday from 10 am to 2 pm. A=B');
    expect(decodeQuotedPrintable('Caf=E9 au lait', 'iso-8859-1')).toBe('Café au lait');
    expect(decodeQuotedPrintable('Already decoded: café', 'utf-8')).toBe('Already decoded: café');
  });

  it('decodes base64 parts', () => {
    const body = 'Bonjour Priya, le quiz est jeudi à 10 h.';
    const eml = `${HEADERS}\nContent-Type: multipart/alternative; boundary=b1\n\n--b1\nContent-Type: text/plain; charset=UTF-8\nContent-Transfer-Encoding: base64\n\n${b64(body).replace(/(.{20})/g, '$1\n')}\n--b1--\n`;
    expect(parseEml(crlf(eml)).body).toBe(body);
    expect(decodeBase64('not base64 at all!')).toBe('not base64 at all!');
  });

  it('turns an HTML-only email into readable text', () => {
    const html = `<html><head><style>p { color: red; }</style><title>Shift</title></head><body>
<p>Hi&nbsp;Priya,</p><p>Can you cover <b>Saturday</b>, 10&nbsp;am&ndash;2&nbsp;pm?<br>Fish &amp; chips after.</p>
<ul><li>Bring your apron</li><li>Park at the back</li></ul><!-- tracking --><script>alert(1)</script></body></html>`;
    const eml = `${HEADERS}\nContent-Type: text/html; charset=utf-8\nContent-Transfer-Encoding: base64\n\n${b64(html)}\n`;
    expect(parseEml(crlf(eml)).body).toBe('Hi Priya,\n\nCan you cover Saturday, 10 am–2 pm?\nFish & chips after.\n\n- Bring your apron\n- Park at the back');
    expect(htmlToText('<div>Quiz&#160;3 &#x2014; Thursday</div>')).toBe('Quiz 3 — Thursday');
  });

  it('decodes encoded words in the subject and sender', () => {
    expect(decodeWords('=?UTF-8?B?Q2Fmw6kgc2hpZnQ=?=')).toBe('Café shift');
    expect(decodeWords('=?utf-8?Q?Quiz_moved?= =?utf-8?Q?_to_Thursday?=')).toBe('Quiz moved to Thursday');
    const parsed = parseEml(crlf('From: =?UTF-8?Q?Ren=C3=A9e?= <r@uni.example>\nSubject: =?UTF-8?Q?Quiz_3?=\n\nBody'));
    expect(parsed).toMatchObject({ from: 'Renée', subject: 'Quiz 3', sentAt: null, body: 'Body' });
  });

  it('joins folded header lines and reads unusual dates, or none', () => {
    const parsed = parseEml('Subject: Shift change for\n the weekend\nFrom: manager@cafe.example\nDate: 2026-11-27T09:14:00-07:00\n\nSee you.');
    expect(parsed).toMatchObject({ subject: 'Shift change for the weekend', from: '', sentAt: '2026-11-27T16:14:00Z' });
    expect(readDate('sometime next week')).toBeNull();
    expect(readDate(undefined)).toBeNull();
  });

  it('takes a .txt file or pasted text that does not start with headers as the message itself', () => {
    const pasted = 'Subject: Can you cover Saturday?\nHi Priya, could you cover 10 to 2?';
    expect(looksLikeEml(pasted)).toBe(false);
    expect(parseEml(pasted)).toEqual({ subject: '', from: '', sentAt: null, body: pasted });
    expect(emailText(parseEml('  Just the message.  '))).toBe('Just the message.');
    expect(looksLikeEml(`${HEADERS}\n\nBody`)).toBe(true);
  });

  it('skips a mailbox "From " line before the headers', () => {
    expect(parseEml(`From marco@cafe.example Fri Nov 27 09:14:00 2026\n${HEADERS}\n\nHi.`).subject).toBe('Can you cover Saturday?');
  });
});
