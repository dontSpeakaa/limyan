const cloudbase = require("@cloudbase/node-sdk");
const crypto = require("crypto");

const app = cloudbase.init({
  env: cloudbase.SYMBOL_CURRENT_ENV,
});

const db = app.database();
const moments = db.collection("moments");

function ok(data = {}) {
  return { ok: true, ...data };
}

function fail(message, code = "BAD_REQUEST") {
  return { ok: false, code, message };
}

function adminToken() {
  return crypto
    .createHash("sha256")
    .update(`${process.env.ADMIN_USER || ""}:${process.env.ADMIN_PASSWORD || ""}`)
    .digest("hex");
}

function assertAdminToken(token) {
  if (!token || token !== adminToken()) {
    throw new Error("NO_AUTH");
  }
}

function cleanText(value, fallback, maxLength) {
  const text = String(value || "").trim();
  return (text || fallback).slice(0, maxLength);
}

exports.main = async (event) => {
  const action = event.action;

  try {
    if (action === "login") {
      const user = String(event.user || "").trim();
      const password = String(event.password || "");

      if (user !== process.env.ADMIN_USER || password !== process.env.ADMIN_PASSWORD) {
        return fail("账号或密码不对", "INVALID_LOGIN");
      }

      return ok({ token: adminToken() });
    }

    if (action === "list") {
      assertAdminToken(event.token);
      const { data } = await moments.orderBy("createdAt", "desc").limit(100).get();
      const fileIDs = data.map((moment) => moment.imageFileID).filter(Boolean);
      if (fileIDs.length) {
        const urlResponse = await app.getTempFileURL({ fileList: fileIDs });
        const fileList = Array.isArray(urlResponse) ? urlResponse : urlResponse.fileList || [];
        const urlMap = new Map(
          fileList.map((file) => [file.fileID, file.tempFileURL || file.download_url || ""]),
        );
        data.forEach((moment) => {
          moment.imageUrl = urlMap.get(moment.imageFileID) || moment.imageUrl || "";
        });
      }
      return ok({ moments: data });
    }

    if (action === "create") {
      assertAdminToken(event.token);

      const imageData = String(event.imageData || "");
      const match = imageData.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,(.+)$/);
      if (!match) {
        return fail("图片格式不正确", "INVALID_IMAGE");
      }

      const ext = match[1].includes("png")
        ? "png"
        : match[1].includes("webp")
          ? "webp"
          : "jpg";
      const buffer = Buffer.from(match[2], "base64");
      if (buffer.length > 5 * 1024 * 1024) {
        return fail("图片太大，请换一张小一点的图片", "IMAGE_TOO_LARGE");
      }

      const now = new Date();
      const cloudPath = `moments/${now.getFullYear()}/${Date.now()}-${Math.random()
        .toString(16)
        .slice(2)}.${ext}`;
      const upload = await app.uploadFile({
        cloudPath,
        fileContent: buffer,
      });

      const urlResponse = await app.getTempFileURL({
        fileList: [upload.fileID],
      });
      const urlResult = Array.isArray(urlResponse)
        ? urlResponse[0]
        : urlResponse.fileList && urlResponse.fileList[0];

      const doc = {
        title: cleanText(event.title, "新的小瞬间", 36),
        text: cleanText(event.text, "这一天也值得被记住。", 220),
        imageFileID: upload.fileID,
        imageUrl: urlResult && urlResult.tempFileURL ? urlResult.tempFileURL : "",
        createdAt: now,
        createdAtText: now.toLocaleDateString("zh-CN", { timeZone: "Asia/Shanghai" }),
      };

      const result = await moments.add(doc);
      return ok({ moment: { ...doc, _id: result.id } });
    }

    if (action === "delete") {
      assertAdminToken(event.token);
      const id = String(event.id || "");
      if (!id) return fail("缺少要删除的 ID", "MISSING_ID");

      const { data } = await moments.doc(id).get();
      if (data && data.imageFileID) {
        await app.deleteFile({ fileList: [data.imageFileID] });
      }
      await moments.doc(id).remove();
      return ok();
    }

    return fail("未知操作", "UNKNOWN_ACTION");
  } catch (error) {
    if (error.message === "NO_AUTH") {
      return fail("请先登录", "NO_AUTH");
    }
    return fail(error.message || "云函数执行失败", "SERVER_ERROR");
  }
};
