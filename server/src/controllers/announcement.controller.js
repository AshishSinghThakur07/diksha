// server/src/controllers/announcement.controller.js
// HTTP request/response handlers for Announcements Management (/api/announcements, Module 19).

const announcementService = require('../services/announcement.service');
const { ANNOUNCEMENT_STATUS } = require('../models/Announcement');

const handle = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

const getMetadata = handle(async (req, res) => {
  const data = await announcementService.getMetadata(req.access);
  res.status(200).json({ success: true, data });
});

const getMyFeed = handle(async (req, res) => {
  const data = await announcementService.getMyFeed(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const getUnreadCount = handle(async (req, res) => {
  const data = await announcementService.getUnreadCount(req.access);
  res.status(200).json({ success: true, data });
});

const listScheduled = handle(async (req, res) => {
  const data = await announcementService.listManagementAnnouncements(req.access, req.query, {
    statusOverride: ANNOUNCEMENT_STATUS.SCHEDULED,
  });
  res.status(200).json({ success: true, data });
});

const listAll = handle(async (req, res) => {
  const data = await announcementService.listManagementAnnouncements(req.access, req.query);
  res.status(200).json({ success: true, data });
});

const create = handle(async (req, res) => {
  const announcement = await announcementService.createAnnouncement(req.access, req.body);
  res.status(201).json({ success: true, data: { announcement } });
});

const getById = handle(async (req, res) => {
  const data = await announcementService.getAnnouncementById(req.access, req.params.id);
  res.status(200).json({ success: true, data });
});

const update = handle(async (req, res) => {
  const announcement = await announcementService.updateAnnouncement(req.access, req.params.id, req.body);
  res.status(200).json({ success: true, data: { announcement } });
});

const remove = handle(async (req, res) => {
  const data = await announcementService.deleteAnnouncement(req.access, req.params.id);
  res.status(200).json({ success: true, data });
});

const publish = handle(async (req, res) => {
  const announcement = await announcementService.publishAnnouncement(req.access, req.params.id, req.body);
  res.status(200).json({ success: true, data: { announcement } });
});

const archive = handle(async (req, res) => {
  const announcement = await announcementService.archiveAnnouncement(req.access, req.params.id, req.body);
  res.status(200).json({ success: true, data: { announcement } });
});

const markRead = handle(async (req, res) => {
  const data = await announcementService.markAsRead(req.access, req.params.id);
  res.status(200).json({ success: true, data });
});

const acknowledge = handle(async (req, res) => {
  const data = await announcementService.acknowledgeAnnouncement(req.access, req.params.id);
  res.status(200).json({ success: true, data });
});

const getReceipts = handle(async (req, res) => {
  const data = await announcementService.getReceiptsAndAnalytics(req.access, req.params.id, req.query);
  res.status(200).json({ success: true, data });
});

const uploadAttachment = handle(async (req, res) => {
  const attachment = await announcementService.addAttachment(req.access, req.params.id, req.file);
  res.status(201).json({ success: true, data: { attachment } });
});

const downloadAttachment = handle(async (req, res) => {
  const doc = await announcementService.downloadAttachment(req.access, req.params.id, req.params.attachmentId);
  res.setHeader('Content-Type', doc.mimeType || 'application/octet-stream');
  res.setHeader('Content-Disposition', `attachment; filename="${String(doc.originalName || 'attachment').replace(/"/g, '')}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.status(200).send(doc.binaryData);
});

const deleteAttachment = handle(async (req, res) => {
  const data = await announcementService.removeAttachment(req.access, req.params.id, req.params.attachmentId);
  res.status(200).json({ success: true, data });
});

module.exports = {
  getMetadata,
  getMyFeed,
  getUnreadCount,
  listScheduled,
  listAll,
  create,
  getById,
  update,
  remove,
  publish,
  archive,
  markRead,
  acknowledge,
  getReceipts,
  uploadAttachment,
  downloadAttachment,
  deleteAttachment,
};
