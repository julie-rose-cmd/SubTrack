import PaymentCheckoutCard from "../../(components)/payment-checkout-card";

type CheckoutSearchParams = Promise<{
  [key: string]: string | string[] | undefined;
}>;

export default async function PaymentCheckoutPage({
  searchParams,
}: {
  searchParams: CheckoutSearchParams;
}) {
  const params = await searchParams;
  const value = params.assessments;
  const selectedAssessmentIds = Array.isArray(value)
    ? value[0]?.split(",")
    : value?.split(",");
  const parkingRequestId = Array.isArray(params["parking-request"])
    ? params["parking-request"][0]
    : params["parking-request"];
  const selectedIds = parkingRequestId
    ? [`parking-${parkingRequestId}`]
    : selectedAssessmentIds;

  return (
    <PaymentCheckoutCard selectedAssessmentIds={selectedIds} parkingRequestId={parkingRequestId} />
  );
}
