-- E4-F3-T3 (#283): biên bản tình trạng là bằng chứng bàn giao, chỉ được thêm mới.
-- Chặn UPDATE / DELETE / TRUNCATE trên ConditionReport và ConditionReportEntry ở tầng PostgreSQL,
-- kể cả sửa ghi chú hay liên kết ảnh (photoUrl), để SQL trực tiếp hoặc lỗi ở tầng nghiệp vụ
-- không đổi được dữ liệu lịch sử. INSERT giữ nguyên: trigger "ConditionReportEntry_snapshot"
-- vẫn chụp nhãn checklist như trước. Không đổi cấu trúc bảng.

CREATE FUNCTION protect_condition_report_history() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% is append-only', TG_TABLE_NAME USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER "ConditionReport_append_only" BEFORE UPDATE OR DELETE ON "ConditionReport"
FOR EACH ROW EXECUTE FUNCTION protect_condition_report_history();

CREATE TRIGGER "ConditionReport_no_truncate" BEFORE TRUNCATE ON "ConditionReport"
FOR EACH STATEMENT EXECUTE FUNCTION protect_condition_report_history();

CREATE TRIGGER "ConditionReportEntry_append_only" BEFORE UPDATE OR DELETE ON "ConditionReportEntry"
FOR EACH ROW EXECUTE FUNCTION protect_condition_report_history();

CREATE TRIGGER "ConditionReportEntry_no_truncate" BEFORE TRUNCATE ON "ConditionReportEntry"
FOR EACH STATEMENT EXECUTE FUNCTION protect_condition_report_history();

-- Liên kết ảnh (#281): khi ảnh đã gắn vào biên bản (attachedReportId NOT NULL) thì bản ghi upload
-- là một phần bằng chứng, không được sửa hay xóa. Vẫn cho phép hai thao tác hợp lệ trên ảnh chờ:
-- gắn ảnh (attachedReportId từ NULL sang có giá trị) và dọn ảnh quá hạn chưa gắn (#282).
CREATE FUNCTION protect_attached_condition_photo() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."attachedReportId" IS NOT NULL THEN
    RAISE EXCEPTION 'attached ConditionPhotoUpload % is append-only', OLD.id USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "ConditionPhotoUpload_attached_append_only" BEFORE UPDATE OR DELETE ON "ConditionPhotoUpload"
FOR EACH ROW EXECUTE FUNCTION protect_attached_condition_photo();

CREATE TRIGGER "ConditionPhotoUpload_no_truncate" BEFORE TRUNCATE ON "ConditionPhotoUpload"
FOR EACH STATEMENT EXECUTE FUNCTION protect_condition_report_history();
