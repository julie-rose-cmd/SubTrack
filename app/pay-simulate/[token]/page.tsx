import SimulatedMobilePayment from "./simulated-mobile-payment";

export default async function SimulatedMobilePaymentPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return <SimulatedMobilePayment token={token} />;
}
