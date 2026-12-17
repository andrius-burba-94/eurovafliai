import { BoneHeader, BoneRows, LoadingPage } from "@/components/board";

export default function Loading() {
  return (
    <LoadingPage label="Loading the sync…" measure="column">
      <BoneHeader action />
      <BoneRows rows={5} titled={false} />
    </LoadingPage>
  );
}
