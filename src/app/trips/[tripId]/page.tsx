import { TravelWorkspace } from "@/components/dashboard/travel-workspace";

export default async function TripPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  return <TravelWorkspace tripId={tripId} />;
}
