import PaymentQrConfirmation from "./payment-qr-confirmation";

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

export default async function PaymentQrPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const token = Array.isArray(params.token) ? params.token[0] : params.token;
  const paymentUrl = Array.isArray(params.url) ? params.url[0] : params.url;
  return <PaymentQrConfirmation token={token ?? ""} paymentUrl={paymentUrl ?? ""} />;
}
