import StoredPaymentReceipt from "./stored-payment-receipt";

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default async function StoredPaymentReceiptPage({
  params,
  searchParams,
}: {
  params: Promise<{ paymentId: string }>;
  searchParams: SearchParams;
}) {
  const [{ paymentId }, query] = await Promise.all([params, searchParams]);
  const source = Array.isArray(query.source) ? query.source[0] : query.source;
  return <StoredPaymentReceipt paymentId={paymentId} source={source === "admin" ? "admin" : "homeowner"} />;
}
