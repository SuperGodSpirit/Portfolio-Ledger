import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import Button from "../components/ui/Button";

const formName = "paisafolio-enquiry";
const inputClass = "mt-2 block min-h-12 w-full rounded-lg border border-ledger-line bg-ledger-input px-4 text-white outline-none transition focus:border-ledger-green";

const EnquiryPage = () => {
  const [status, setStatus] = useState<"idle" | "sending" | "sent">("idle");
  const [error, setError] = useState("");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (status !== "idle") return;

    const form = event.currentTarget;
    const fields = new FormData(form);
    const name = String(fields.get("name") ?? "").trim();
    const phone = String(fields.get("phone") ?? "").trim();
    const digits = phone.replace(/\D/g, "");
    if (!name || !/^\+?[\d\s().-]+$/.test(phone) || digits.length < 7 || digits.length > 15) {
      setError(!name ? "Enter your name." : "Enter a valid phone number, including the country code if needed.");
      return;
    }

    setError("");
    setStatus("sending");
    try {
      const body = new URLSearchParams({
        "form-name": formName,
        "bot-field": String(fields.get("bot-field") ?? ""),
        name,
        phone,
        email: String(fields.get("email") ?? "").trim(),
      });
      const response = await fetch("/__forms.html", {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
      });
      if (!response.ok) throw new Error("Form submission failed");
      form.reset();
      setStatus("sent");
    } catch {
      setError("Couldn’t send your enquiry. Please try again.");
      setStatus("idle");
    }
  };

  return (
    <main className="phone-status min-h-screen bg-ledger-ink px-4 py-10 text-ledger-steel sm:px-8 sm:py-16">
      <section className="mx-auto max-w-2xl rounded-2xl border border-ledger-line bg-ledger-panel px-5 py-8 sm:p-10">
        <Link to="/login" className="text-sm font-medium text-ledger-green hover:underline">PaisaFolio</Link>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight text-white">Enquire about access</h1>
        <p className="mt-2 text-sm text-ledger-label">Leave your contact details and an administrator can follow up.</p>

        {status === "sent" ? (
          <p role="status" className="mt-7 rounded-lg border border-ledger-green/30 bg-ledger-green/10 p-4 text-sm text-ledger-green">
            Your enquiry was sent. Thank you.
          </p>
        ) : (
          <form name={formName} method="POST" className="mt-7 grid gap-5 sm:grid-cols-2" onSubmit={submit}>
            <input name="form-name" type="hidden" value={formName} />
            <div hidden><label>Leave this field blank<input name="bot-field" tabIndex={-1} autoComplete="off" /></label></div>
            <label className="min-w-0 text-sm font-medium">
              Name
              <input className={inputClass} name="name" autoComplete="name" maxLength={100} required />
            </label>
            <label className="min-w-0 text-sm font-medium">
              Phone number
              <input className={inputClass} name="phone" type="tel" autoComplete="tel" maxLength={32} required />
            </label>
            <label className="min-w-0 text-sm font-medium sm:col-span-2">
              Email
              <input className={inputClass} name="email" type="email" autoComplete="email" maxLength={254} required />
            </label>
            <p className="text-sm text-ledger-muted sm:col-span-2">
              Netlify processes your details and emails them to the PaisaFolio administrator for follow-up.
              {" "}<Link to="/privacy" className="text-ledger-blue hover:underline">Privacy policy</Link>
            </p>
            {error && <p role="alert" className="text-sm text-ledger-error-text sm:col-span-2">{error}</p>}
            <Button type="submit" isLoading={status === "sending"} className="sm:col-span-2">
              {status === "sending" ? "Sending enquiry…" : "Send enquiry"}
            </Button>
          </form>
        )}
      </section>
    </main>
  );
};

export default EnquiryPage;
