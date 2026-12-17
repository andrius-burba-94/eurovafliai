import { BoneHeader, BoneRows, LoadingPage } from "@/components/board";

export default function Loading() {
  return (
    <LoadingPage label="Loading player mapping…">
      <BoneHeader />
      <BoneRows rows={10} />
    </LoadingPage>
  );
}
