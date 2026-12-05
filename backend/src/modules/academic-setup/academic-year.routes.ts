import { Router, type Request } from "express";
import { authenticate } from "../../middlewares/authenticate";
import { requireBranchAccess } from "../../middlewares/branch-access";
import { authorize } from "../../middlewares/authorize";
import { validateRequest } from "../../middlewares/validate-request";
import {
  activateAcademicYear,
  createAcademicYear,
  deactivateAcademicYear,
  listAcademicYears,
  setCurrentAcademicYear,
  updateAcademicYear,
} from "./academic-year.controller";
import {
  academicYearParamsSchema,
  createAcademicYearSchema,
  listAcademicYearsSchema,
  updateAcademicYearSchema,
} from "./academic-year.validation";

const academicYearRouter = Router();

const readBranchId = (request: Request) => {
  const { branchId } = request.params;
  return typeof branchId === "string" ? branchId : undefined;
};

academicYearRouter.get(
  "/branches/:branchId",
  authenticate,
  authorize("academic-setup.read"),
  requireBranchAccess("academic-setup.read", readBranchId),
  validateRequest(listAcademicYearsSchema),
  listAcademicYears,
);
academicYearRouter.post(
  "/branches/:branchId",
  authenticate,
  authorize("academic-setup.create"),
  requireBranchAccess("academic-setup.create", readBranchId),
  validateRequest(createAcademicYearSchema),
  createAcademicYear,
);
academicYearRouter.patch(
  "/branches/:branchId/:academicYearId",
  authenticate,
  authorize("academic-setup.update"),
  requireBranchAccess("academic-setup.update", readBranchId),
  validateRequest(updateAcademicYearSchema),
  updateAcademicYear,
);
academicYearRouter.post(
  "/branches/:branchId/:academicYearId/current",
  authenticate,
  authorize("academic-setup.update"),
  requireBranchAccess("academic-setup.update", readBranchId),
  validateRequest(academicYearParamsSchema),
  setCurrentAcademicYear,
);
academicYearRouter.post(
  "/branches/:branchId/:academicYearId/activate",
  authenticate,
  authorize("academic-setup.update"),
  requireBranchAccess("academic-setup.update", readBranchId),
  validateRequest(academicYearParamsSchema),
  activateAcademicYear,
);
academicYearRouter.post(
  "/branches/:branchId/:academicYearId/deactivate",
  authenticate,
  authorize("academic-setup.deactivate"),
  requireBranchAccess("academic-setup.deactivate", readBranchId),
  validateRequest(academicYearParamsSchema),
  deactivateAcademicYear,
);

export default academicYearRouter;
