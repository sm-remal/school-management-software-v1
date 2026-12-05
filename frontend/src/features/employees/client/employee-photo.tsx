"use client";

import { PhotoBox } from "@/components/shared";
import { getEmployeePhoto, removeEmployeePhoto, uploadEmployeePhoto } from "./employee-api";

// The staff photo, used on ID cards. Same rules as student photos.

type EmployeePhotoProps = Readonly<{
  branchId: string;
  employeeId: string;
  employeeName: string;
  photoFileId: string | null;
  accessToken: string;
  canUpdate: boolean;
  requireCsrf: () => string;
  onChanged: () => Promise<void>;
}>;

const EmployeePhoto = ({
  branchId,
  employeeId,
  employeeName,
  photoFileId,
  accessToken,
  canUpdate,
  requireCsrf,
  onChanged,
}: EmployeePhotoProps) => (
  <PhotoBox
    fetchPhoto={() => getEmployeePhoto(branchId, employeeId, accessToken)}
    name={employeeName}
    onChanged={onChanged}
    photoFileId={photoFileId}
    queryKey={["employees", branchId, "photo", employeeId, photoFileId]}
    remove={canUpdate ? () => removeEmployeePhoto(branchId, employeeId, accessToken, requireCsrf()) : undefined}
    upload={
      canUpdate ? (file) => uploadEmployeePhoto(branchId, employeeId, file, accessToken, requireCsrf()) : undefined
    }
  />
);

export { EmployeePhoto };
