/**
 * Service-request controller.
 */
const { parseId } = require('../utils/validators');
const { pushRecent, readRecent } = require('../utils/cookies');

module.exports = (requestService) => ({
  async list(req, res) {
    res.json({ data: await requestService.list(req.user, req.query) });
  },

  async create(req, res) {
    const request = await requestService.create(req.user, req.body);
    res.status(201).location(`/api/requests/${request.id}`).json({ data: { request } });
  },

  /** Recently viewed requests, read from the sh_recent tracking cookie. */
  async recent(req, res) {
    res.json({ data: { items: await requestService.getMany(req.user, readRecent(req)) } });
  },

  async get(req, res) {
    const id = parseId(req.params.id);
    const request = await requestService.get(req.user, id);
    pushRecent(req, res, id);
    res.json({ data: { request } });
  },

  async update(req, res) {
    const request = await requestService.updateDetails(req.user, parseId(req.params.id), req.body);
    res.json({ data: { request } });
  },

  async changeStatus(req, res) {
    const request = await requestService.changeStatus(req.user, parseId(req.params.id), req.body);
    res.json({ data: { request } });
  },

  async assign(req, res) {
    const request = await requestService.assign(req.user, parseId(req.params.id), req.body?.employeeId);
    res.json({ data: { request } });
  },

  async remove(req, res) {
    await requestService.remove(req.user, parseId(req.params.id));
    res.status(204).end();
  },

  async listComments(req, res) {
    res.json({ data: { comments: await requestService.listComments(req.user, parseId(req.params.id)) } });
  },

  async addComment(req, res) {
    const comment = await requestService.addComment(req.user, parseId(req.params.id), req.body);
    res.status(201).json({ data: { comment } });
  },

  async history(req, res) {
    res.json({ data: { history: await requestService.history(req.user, parseId(req.params.id)) } });
  },
});
