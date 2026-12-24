// How the browser proves to the API which account it acts for (ADR-0025): AT Protocol service
// auth. The account's own PDS signs a token for one audience and one method
// (`com.atproto.server.getServiceAuth`), and the API checks it against the account's DID document.

/** The audience of every token meant for the Leksis API. */
export const LEKSIS_SERVICE_DID = "did:web:leksis.eu";

/** The method a token is asked for: one per route, so that a token for one opens no other. */
export const ACCOUNT_METHODS = {
  /** GET /courses/:plugin/lessons/:lesson, for the owner of a private plugin. */
  getLesson: "eu.leksis.course.getLesson",
  /** The course editor, `/editor/:plugin…`: for the plugin's owner alone. */
  editorCourse: "eu.leksis.editor.getCourse",
  editorSaveCourse: "eu.leksis.editor.saveCourse",
  editorLesson: "eu.leksis.editor.getLesson",
  editorSaveLesson: "eu.leksis.editor.saveLesson",
  editorPreview: "eu.leksis.editor.previewCourse",
  editorPreviewLesson: "eu.leksis.editor.previewLesson",
  editorPreviewNext: "eu.leksis.editor.previewExercise",
  editorSentences: "eu.leksis.editor.getSentences",
  editorCheck: "eu.leksis.editor.checkCourse",
  editorPublish: "eu.leksis.editor.publishCourse",
  editorDiscard: "eu.leksis.editor.discardChanges",
  editorExport: "eu.leksis.editor.exportCourse",
  editorVersions: "eu.leksis.editor.getVersions",
  editorRestore: "eu.leksis.editor.restoreVersion",
  /** GET /editor/:plugin/learners: who follows the course. */
  editorLearners: "eu.leksis.editor.getLearners",
  /** GET and POST /editor, POST /editor/:plugin/delete: courses not published yet, for whoever started them. */
  editorOwnCourses: "eu.leksis.editor.getOwnCourses",
  editorStart: "eu.leksis.editor.startCourse",
  editorDelete: "eu.leksis.editor.deleteCourse",
  /** PUT /corpora/:corpus/languages/:tag, for anyone on an open corpus. */
  addCorpusLanguage: "eu.leksis.corpus.addLanguage",
  /** PUT /corpora/:corpus/closed and POST /corpora/:corpus/sentences/:address/settle: its owner alone. */
  closeCorpus: "eu.leksis.corpus.setClosed",
  settleSentence: "eu.leksis.corpus.settleSentence",
  /** GET /corpora/:corpus/sentences/:address/comments with the hidden ones, and PUT /corpora/:corpus/comments/hidden: the same. */
  getComments: "eu.leksis.corpus.getComments",
  hideComment: "eu.leksis.corpus.hideComment",
  /** PUT /learn/me/account: this browser's learner session is the account's. */
  linkLearner: "eu.leksis.learn.linkAccount",
  /** DELETE /learn/me/account: no session is the account's any more, on any device. */
  unlinkLearner: "eu.leksis.learn.unlinkAccount",
  /** DELETE /learn/me/weight: the account's next votes weigh 1, on any device. Nothing else changes. */
  stopWeighing: "eu.leksis.learn.stopWeighing",
  /** PUT /learn/me/name: the owners of the courses this session follows see the account's name. DELETE: no owner does any more. */
  showLearnerName: "eu.leksis.learn.showName",
  hideLearnerName: "eu.leksis.learn.hideName",
  /** GET /corpora/:corpus/sentences/:address with `voter`: what one's own votes weigh. */
  getOwnVotes: "eu.leksis.corpus.getOwnVotes",
  /** GET /leaderboards/me: one's own places. */
  getOwnPlaces: "eu.leksis.leaderboard.getOwnPlaces",
  /** PUT /leaderboards/me: the account asks to appear. DELETE: it no longer does. */
  joinLeaderboards: "eu.leksis.leaderboard.join",
  leaveLeaderboards: "eu.leksis.leaderboard.leave",
} as const;
export type AccountMethod = (typeof ACCOUNT_METHODS)[keyof typeof ACCOUNT_METHODS];
