import { Controller, Get } from "@nestjs/common";
import { FeatureFlagsService } from "./feature-flags.service";

@Controller("features")
export class FeatureFlagsController {
  constructor(private readonly featureFlags: FeatureFlagsService) {}

  @Get("prediction")
  getPredictionStatus() {
    return this.featureFlags.getPredictionStatus();
  }
}
