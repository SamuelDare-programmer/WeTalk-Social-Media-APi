import { Suspense } from "react";
import Signup from "../../../src/views/Signup";
import LoadingScreen from "../../../src/components/LoadingScreen";

export default function Page() {
  return (
    <Suspense fallback={<LoadingScreen />}>
      <Signup />
    </Suspense>
  );
}
