import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UseGuards,
} from "@nestjs/common";
import { Roles } from "../auth/decorators/roles.decorator";
import { RolesGuard } from "../auth/guards/roles.guard";
import { WorkerSessionGuard } from "../auth/guards/worker-session.guard";
import { UserRole } from "../generated/prisma/client";
import { CreateCategoryDto, UpdateCategoryDto } from "./dto/manage-category.dto";
import { CitizenOriginGuard } from "./guards/citizen-origin.guard";
import { IncidentsService } from "./incidents.service";

@Controller("admin/categories")
@UseGuards(WorkerSessionGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class AdminCategoriesController {
  constructor(private readonly incidents: IncidentsService) {}

  @Get()
  list() {
    return this.incidents.listAdminCategories();
  }

  @Post()
  @UseGuards(CitizenOriginGuard)
  create(@Body() input: CreateCategoryDto) {
    return this.incidents.createCategory(input);
  }

  @Patch(":id")
  @UseGuards(CitizenOriginGuard)
  update(@Param("id", new ParseUUIDPipe()) id: string, @Body() input: UpdateCategoryDto) {
    return this.incidents.updateCategory(id, input);
  }

  @Delete(":id")
  @UseGuards(CitizenOriginGuard)
  remove(@Param("id", new ParseUUIDPipe()) id: string) {
    return this.incidents.deleteCategory(id);
  }
}
