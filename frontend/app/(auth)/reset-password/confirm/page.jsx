import { Suspense } from "react";
import ResetPasswordConfirm from "../../../../src/views/ResetPasswordConfirm";
import LoadingScreen from "../../../../src/components/LoadingScreen";

export default function Page() {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <ResetPasswordConfirm />
    </Suspense>
  );
}
