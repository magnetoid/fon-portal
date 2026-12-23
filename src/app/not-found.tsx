import Link from "next/link";

export default function NotFound() {
  return (
    <div className="notice">
      <h1>Page not found</h1>
      <p>There is no page at this address.</p>
      <Link href="/" className="button button-primary">Back to Company Home</Link>
    </div>
  );
}
