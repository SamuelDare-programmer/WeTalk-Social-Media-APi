import { Suspense } from "react";
import ForgotPassword from "../../../src/views/ForgotPassword";
import LoadingScreen from "../../../src/components/LoadingScreen";

export default function Page() {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <ForgotPassword />
    </Suspense>
  );
}
