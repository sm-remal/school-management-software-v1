"use client";

import { PhotoBox } from "@/components/shared";
import { getStudentPhoto, removeStudentPhoto, uploadStudentPhoto } from "./student-api";

type StudentPhotoProps = Readonly<{
  branchId: string;
  studentId: string;
  studentName: string;
  photoFileId: string | null;
  accessToken: string;
  canUpdate: boolean;
  requireCsrf: () => string;
  onChanged: () => Promise<void>;
}>;

const StudentPhoto = ({
  branchId,
  studentId,
  studentName,
  photoFileId,
  accessToken,
  canUpdate,
  requireCsrf,
  onChanged,
}: StudentPhotoProps) => (
  <PhotoBox
    fetchPhoto={() => getStudentPhoto(branchId, studentId, accessToken)}
    name={studentName}
    onChanged={onChanged}
    photoFileId={photoFileId}
    queryKey={["students", branchId, "photo", studentId, photoFileId]}
    remove={
      canUpdate ? () => removeStudentPhoto(branchId, studentId, accessToken, requireCsrf()) : undefined
    }
    upload={
      canUpdate
        ? (file) => uploadStudentPhoto(branchId, studentId, file, accessToken, requireCsrf())
        : undefined
    }
  />
);

export { StudentPhoto };
export { checkPhotoFile } from "@/components/shared";
