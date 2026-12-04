
import React, { useState, useEffect, useLayoutEffect, useRef, useCallback } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import {
  Calendar, Clock, User, Share2, Facebook,
  ThumbsUp, ThumbsDown, MessageSquare, MoreHorizontal,
  ChevronDown, Copy, Tag, MapPin, ArrowRight,
  Zap, Camera, Trash2, Edit,
} from "lucide-react";
import { FaXTwitter, FaWhatsapp } from "react-icons/fa6";
import "./ArticalDetails.css";
import Advertisement from "../Advertisment/Advertisment";
import { votePoll } from "../../../api/user/poll";
import {
  getAdvertisementPool,
  type Advertisement as AdType,
} from "../../../api/user/advertisementPool";
import {
  fetchComments,
  postComment,
  postReply,
  reactComment,
  deleteComment,
  editComment,
} from "../../../api/user/comment";
import { trackPageView, trackReadTime } from "../../../api/analytics";
import { trackRead, trackShare } from "../../../api/user/userauth";
import { useAuth } from "../../../context/AuthContext";
import { getApiBaseUrl } from "../../../utils/apiBase";
import { getShareUrl, getWhatsAppShareUrl, buildShareMeta } from "../../../utils/share";
import NotFound404 from "../Errors/NotFound404";
import {
  loadTwitterWidgetScript,
  initializeTwitterWidgets,
  prepareTwitterWidgetWidths,
} from "../../../components/Common/TwitterEmbed/twitterWidgetLoader";
import Preloader from "../../Admin/Preloader/Preloder";
import { formatLiveTime } from "../../../utils/timezone";
import { isLiveArticle, isBreakingArticle } from "../../../utils/statusUtils";
import { StatusBadge } from "../../UI/StatusBadge";
import toast from "react-hot-toast";
// ─── Types ────────────────────────────────────────────────────────────────────
type VoteType = "like" | "dislike" | null;

interface CommentType {
  id: string;
  author: string;
  avatar: string;
  profilePic?: string | null;
  time: string;
  text: string;
  likes: number;
  dislikes: number;
  userVote: VoteType;
  isVerified?: boolean;
  replies: CommentType[];
  userId: string;
}

interface LiveUpdate {
  id: number;
  time: string;
  text: string;
  timestamp: string;
  title?: string;
  isHighlight?: boolean;
  isBreaking?: boolean;
  imageUrl?: string;
  imageCaption?: string;
  imageCredit?: string;
  tweetUrl?: string;
  poll?: {
    question: string;
    totalVotes?: number;
    options: { id: string; label: string; votes: number }[];
  };
  sourceUrl?: string;
  sourceLabel?: string;
  tags?: string[];
}

interface ArticleData {
  id: string;
  headline: string;
  shortTitle?: string;
  excerpt?: string;
  content: string;
  category: { id: string; name: string; slug: string };
  categoryId?: string;
  parentCategory: { id: string; name: string; slug: string };
  author: string;
  publishedAt?: string;
  readTime: string;
  imageUrl?: string;
  imageCaption?: string;
  photoCredit?: string;
  isLive: boolean;
  isBreaking: boolean;
  liveUpdates: LiveUpdate[];
  tags: string[];
  views: number;
  location?: string;
  slug?: string;
  metaTitle?: string;
  metaDescription?: string;
  language?: string;
}

interface PreparedArticleContent {
  html: string;
  tweetCount: number;
}

// ─── Constants ────────────────────────────────────────────────────────────────
const BASE = getApiBaseUrl();
const TWITTER_PRELOADER_TIMEOUT_MS = 1500;
const TWEET_LOADING_TEXT = "Loading post...";

// ─── Helpers ───────────────────────────────────────────────────────────────────
function formatDate(iso?: string): string {
  if (!iso) return "Recently";
  return new Date(iso).toLocaleDateString("en-IN", { dateStyle: "medium" });
}

function formatTimeAgo(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins  = Math.floor(diff / 60000);
  if (mins < 1)  return "Just now";
  if (mins < 60) return `${mins} minute${mins > 1 ? "s" : ""} ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)  return `${hrs} hour${hrs > 1 ? "s" : ""} ago`;
  const days = Math.floor(hrs / 24);
  return `${days} day${days > 1 ? "s" : ""} ago`;
}

function calcReadTime(html: string): string {
  const text  = html.replace(/<[^>]+>/g, " ");
  const words = text.trim().split(/\s+/).length;
  return `${Math.max(1, Math.ceil(words / 200))} min read`;
}

function normalizeArticle(raw: any): ArticleData {
  const categoryIdObj =
    raw.categoryId && typeof raw.categoryId === "object"
      ? raw.categoryId
      : null;

  const parentCategoryObj =
    raw.parentCategory && typeof raw.parentCategory === "object"
      ? raw.parentCategory
      : null;

  const category = categoryIdObj
    ? {
        id: String(categoryIdObj._id ?? categoryIdObj.id ?? ""),
        name: categoryIdObj.name ?? "",
        slug: categoryIdObj.slug ?? "",
      }
    : {
        id: String(raw.categoryId ?? ""),
        name: raw.categoryName ?? raw.category ?? "",
        slug: "",
      };

  const parentCategory = parentCategoryObj
    ? {
        id: String(parentCategoryObj._id ?? parentCategoryObj.id ?? ""),
        name: parentCategoryObj.name ?? "",
        slug: parentCategoryObj.slug ?? "",
      }
    : {
        id: "",
        name: raw.parentCategoryName ?? "",
        slug: "",
      };

  return {
    id:       String(raw._id ?? raw.id ?? ""),
    headline: raw.headline ?? raw.title ?? "",
    shortTitle: raw.shortTitle,
    excerpt:  raw.excerpt ?? raw.subtitle,
    content:  raw.content ?? "",
    category,
    categoryId:
      categoryIdObj?._id
        ? String(categoryIdObj._id)
        : String(raw.categoryId ?? ""),
    parentCategory,
    author:
      typeof raw.authorId === "object"
        ? raw.authorId?.name ?? "LocalNewz Team"
        : "LocalNewz Team",
    publishedAt:  raw.publishedAt,
    readTime:     calcReadTime(raw.content ?? ""),
    imageUrl:     raw.featuredImage ?? raw.imageUrl ?? raw.img,
    imageCaption: raw.imageCaption,
    photoCredit:  raw.photoCredit,
    isLive:       isLiveArticle({ articleType: raw.articleType, statusType: raw.statusType } as any),
    isBreaking:   isBreakingArticle({ articleType: raw.articleType, statusType: raw.statusType, breakingNewsTicker: raw.breakingNewsTicker } as any),
    liveUpdates:  Array.isArray(raw.liveUpdates) ? raw.liveUpdates : [],
    tags:         Array.isArray(raw.tags) ? raw.tags : [],
    views:        raw.views ?? 0,
    location:     raw.location,
    slug:         raw.slug,
    metaTitle:    raw.metaTitle,
    metaDescription: raw.metaDescription,
    language:     raw.language,
  };
}

function findTweetPermalink(blockquote: HTMLElement): HTMLAnchorElement | null {
  const anchors = Array.from(
    blockquote.querySelectorAll<HTMLAnchorElement>("a[href]"),
  );

  // The date/permalink is the final link in the standard blockquote markup.
  // Prefer the last status URL so links inside the tweet text are not mistaken
  // for the post itself.
  for (let index = anchors.length - 1; index >= 0; index -= 1) {
    if (/\/status(?:es)?\/\d+/i.test(anchors[index].href)) {
      return anchors[index];
    }
  }

  return anchors[anchors.length - 1] ?? null;
}

/**
 * Place a stable slot around the original Twitter blockquote before the article
 * HTML is committed to the DOM. The slot keeps the loading/fallback UI in place
 * even when Twitter replaces the blockquote with its iframe.
 */
function createTweetSlot(
  blockquote: HTMLElement,
  url: string,
): HTMLElement | null {
  const parent = blockquote.parentNode;
  if (!parent) return null;

  // Do not change the blockquote itself. Its exact class/attributes/innerHTML
  // must stay untouched for Twitter's official scanner. The opaque loading
  // overlay is a sibling painted above it and only hides the raw link
  // visually; it does not alter how widgets.js sees or renders the blockquote.
  const doc = blockquote.ownerDocument;
  const slot = doc.createElement("div");
  slot.className = "tweet-embed-slot tweet-embed-pending";
  slot.setAttribute("aria-busy", "true");
  slot.dataset.tweetUrl = url;

  const loading = doc.createElement("div");
  loading.className = "tweet-embed-loading";
  loading.setAttribute("role", "status");

  const spinner = doc.createElement("span");
  spinner.className = "tweet-embed-spinner";
  spinner.setAttribute("aria-hidden", "true");

  const loadingText = doc.createElement("span");
  loadingText.textContent = TWEET_LOADING_TEXT;

  loading.appendChild(spinner);
  loading.appendChild(loadingText);

  const fallback = doc.createElement("a");
  fallback.className = "tweet-embed-fallback";
  fallback.href = url || "#";
  fallback.target = "_blank";
  fallback.rel = "noopener noreferrer";
  fallback.textContent = "View post on X";

  parent.insertBefore(slot, blockquote);
  slot.appendChild(loading);
  slot.appendChild(blockquote);
  slot.appendChild(fallback);

  return slot;
}

function prepareArticleContent(html: string): PreparedArticleContent {
  if (!html || !html.includes("twitter-tweet")) {
    return { html, tweetCount: 0 };
  }

  try {
    const doc = new DOMParser().parseFromString(html, "text/html");
    const blockquotes = Array.from(
      doc.querySelectorAll<HTMLElement>("blockquote.twitter-tweet"),
    );

    let tweetCount = 0;
    blockquotes.forEach((blockquote) => {
      if (blockquote.closest(".tweet-embed-slot")) return;

      const permalink = findTweetPermalink(blockquote);
      const url = permalink?.href ?? "";
      if (createTweetSlot(blockquote, url)) {
        tweetCount += 1;
      }
    });

    if (tweetCount === 0) {
      return { html, tweetCount: 0 };
    }

    return { html: doc.body.innerHTML, tweetCount };
  } catch {
    return { html, tweetCount: 0 };
  }
}

function hasRenderedTwitterWidget(slot: HTMLElement): boolean {
  return !!slot.querySelector("iframe");
}

// ─── Poll Component ───────────────────────────────────────────────────────────
interface PollProps {
  update: LiveUpdate;
  onVote: (updateId: string, optionId: string) => void;
}

const PollBlock: React.FC<PollProps> = ({ update, onVote }) => {
  if (!update.poll) return null;

  const storageKey = `poll_${update.id}`;
  const hasVoted   = !!localStorage.getItem(storageKey);
  const selectedId = localStorage.getItem(storageKey);
  const total      = update.poll.options.reduce((s, o) => s + o.votes, 0);

  return (
    <div className="live-update-poll">
      <p className="live-poll-q">{update.poll.question}</p>
      {update.poll.options.map((opt, i) => {
        const pct        = total > 0 ? Math.round((opt.votes / total) * 100) : 0;
        const isSelected = selectedId === opt.id;

        if (hasVoted) {
          return (
            <div key={i} className={`live-poll-option${isSelected ? " live-poll-option--selected" : ""}`}>
              <div className="live-poll-option-top">
                <span className="live-poll-option-label">
                  {isSelected && <span style={{ marginRight: 6, fontSize: 12 }}>✔</span>}
                  {opt.label}
                </span>
                <span className="live-poll-pct">{pct}%</span>
              </div>
              <div className="live-poll-bar-wrap">
                <div className="live-poll-bar" style={{ width: `${pct}%` }} />
              </div>
            </div>
          );
        }

        return (
          <button
            key={i}
            className="live-poll-btn"
            onClick={() => { localStorage.setItem(storageKey, opt.id); onVote(String(update.id), opt.id); }}
          >
            {opt.label}
          </button>
        );
      })}
      {hasVoted && total > 0 && (
        <p className="live-poll-votes">{total.toLocaleString()} {total === 1 ? "vote" : "votes"}</p>
      )}
    </div>
  );
};

// ─── Live Tweet Slot ──────────────────────────────────────────────────────────
interface LiveTweetSlotProps {
  url: string;
}

// Memoized so live polling updates do not re-render the DOM that Twitter has
// already converted into an iframe.
const LiveTweetSlot = React.memo(function LiveTweetSlot({ url }: LiveTweetSlotProps) {
  return (
    <div
      className="tweet-embed-slot tweet-embed-pending"
      data-tweet-url={url}
      aria-busy="true"
    >
      <div className="tweet-embed-loading" role="status">
        <span className="tweet-embed-spinner" aria-hidden="true" />
        <span>{TWEET_LOADING_TEXT}</span>
      </div>
      <blockquote className="twitter-tweet" data-theme="light">
        <a href={url}>{url}</a>
      </blockquote>
      <a
        className="tweet-embed-fallback"
        href={url}
        target="_blank"
        rel="noopener noreferrer"
      >
        View post on X
      </a>
    </div>
  );
});

const ArticleBodyHtml = React.memo(function ArticleBodyHtml({
  html,
  bodyRef,
}: {
  html: string;
  bodyRef: React.RefObject<HTMLDivElement | null>;
}) {
  return (
    <div
      className="article-body"
      ref={bodyRef}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
});

// ─── Main Component ───────────────────────────────────────────────────────────
const ArticleDetail: React.FC = () => {
  const { articleId } = useParams<{ articleId: string }>();
  const navigate      = useNavigate();
  const { user, openLogin } = useAuth();

  // ── Article state ────────────────────────────────────────────────────────
  const [article,    setArticle]    = useState<ArticleData | null>(null);
  const [loading,    setLoading]    = useState(true);
  const [error,      setError]      = useState<string | null>(null);
  const [twitterPreparing, setTwitterPreparing] = useState(false);

  // ── Sidebar ──────────────────────────────────────────────────────────────
  const [recentNews,  setRecentNews]  = useState<any[]>([]);
  const [relatedNews, setRelatedNews] = useState<any[]>([]);

  // ── Live updates ─────────────────────────────────────────────────────────
  const [liveUpdates,    setLiveUpdates]    = useState<LiveUpdate[]>([]);
  const [newUpdateCount, setNewUpdateCount] = useState(0);

  // ── Current logged-in site user ──────────────────────────────────────────
  const [currentUser, setCurrentUser] = useState<{
    id: string; name: string; email: string | null; initials: string; profilePic: string | null;
  } | null>(null);

  useEffect(() => {
  if (!user) {
    setCurrentUser(null);
    return;
  }

  setCurrentUser({
    id: user.id,
    name: user.name,
    email: user.email,
    initials: user.name
      .split(" ")
      .map((w) => w[0])
      .join("")
      .toUpperCase()
      .slice(0, 2),
    profilePic: user.profilePic ?? null,
  });
}, [user]);

  // ── Comment state ────────────────────────────────────────────────────────
  const [comments,       setComments]       = useState<CommentType[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [submitLoading,  setSubmitLoading]  = useState(false);
  const [replyingToId,   setReplyingToId]   = useState<string | null>(null);
  const [replyLoading,   setReplyLoading]   = useState(false);
  const [openMenuId,     setOpenMenuId]     = useState<string | null>(null);
  const [commentError,   setCommentError]   = useState<string | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editText,         setEditText]         = useState("");
  const [editLoading,      setEditLoading]      = useState(false);

  const commentInputRef    = useRef<HTMLDivElement>(null);
  const replyInputRef      = useRef<HTMLDivElement>(null);
  const liveRef            = useRef<HTMLDivElement>(null);
  const liveCountRef       = useRef(0);
  const articlePageRef     = useRef<HTMLDivElement>(null);
  const articleBodyRef     = useRef<HTMLDivElement>(null);
  const articleApiCompletedAtRef = useRef<number | null>(null);
  const twitterScriptPromiseRef = useRef<Promise<void> | null>(null);
  // Tracks which articleId we have already fired trackPageView for.
  // Prevents a double-fire when currentUser state settles after article loads.
  const pageViewTrackedRef = useRef<string | null>(null);
  // viewId returned by trackPageView — ties trackReadTime to this exact visit.
  const viewIdRef          = useRef<string | null>(null);
  // Accumulates ACTIVE read time (tab visible, user on page) in seconds.
  const activeSecsRef      = useRef(0);
  // Wall-clock timestamp of when the tab last became visible.
  const visibleSinceRef    = useRef<number | null>(null);
  // How many of activeSecsRef's seconds have already been sent to the
  // personal reading-history endpoint (trackRead uses $inc, so we only
  // ever send the delta since the last report).
  const lastReportedPersonalSecsRef = useRef(0);

  // ── Close comment menu on outside click / Escape ────────────────────────────
  useEffect(() => {
    const handleMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!openMenuId) return;
      // Check if click is inside the currently open menu wrap
      const openMenuWrap = document.querySelector('.cmt-dropdown');
      if (openMenuWrap && !openMenuWrap.contains(target)) {
        // Also check if clicking the more button itself (which toggles)
        const moreBtn = document.querySelector('.cmt-more-btn');
        if (moreBtn && moreBtn.contains(target)) return;
        setOpenMenuId(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && openMenuId) {
        setOpenMenuId(null);
      }
    };
    document.addEventListener("mousedown", handleMouseDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleMouseDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenuId]);

  const [ads, setAds] = useState<{
  cards: AdType[];
  strips: AdType[];
}>({
  cards: [],
  strips: [],
});

  // ── Analytics Tracking (Page Views & Read Time) ──────────────────────────
  useEffect(() => {
    // Do not count the API/Twitter preparation overlay as reading time, and do
    // not register the page view until the article is actually revealed.
    if (!article?.id || loading || twitterPreparing) return;

    // Fire exactly once per article visit. The ref guard blocks re-runs when
    // currentUser state settles after the article loads, which would otherwise
    // send a second pageview with a different visitorId (guest hash vs email)
    // and inflate unique visitor counts.
    if (pageViewTrackedRef.current === article.id) return;
    pageViewTrackedRef.current = article.id;

    // Reset active-time accumulators for this new visit.
    activeSecsRef.current   = 0;
    viewIdRef.current       = null;
    visibleSinceRef.current = document.visibilityState === "visible" ? Date.now() : null;
    lastReportedPersonalSecsRef.current = 0;

    let sessionId = localStorage.getItem("news_session_id");
    if (!sessionId) {
      sessionId = crypto.randomUUID();
      localStorage.setItem("news_session_id", sessionId);
    }

    const userEmail = currentUser?.email ?? null;

    // trackPageView is async and returns a viewId. We store it in a ref so
    // trackReadTime always uses the ID for THIS visit, not a stale one.
    trackPageView(article.id, sessionId, userEmail).then((id) => {
      viewIdRef.current = id;
    });

    // Personal "reading history" tracking (per logged-in site user).
    // Fired once on load (duration 0) so the article shows up in the
    // profile's Reading History even on a very short visit; sendReadTime()
    // below tops up the accumulated duration as the user stays on the page.
    if (currentUser) {
      trackRead(article.id, 0);
    }

    // ── Active time tracking ──────────────────────────────────────────────────
    // We only count seconds where the tab is visible and the user is on the page.
    // visibilitychange pauses/resumes the clock; beforeunload + cleanup flush it.

    const flushActiveTime = () => {
      // Add the time accrued since the tab last became visible.
      if (visibleSinceRef.current !== null) {
        activeSecsRef.current += Math.floor((Date.now() - visibleSinceRef.current) / 1000);
        visibleSinceRef.current = null;
      }
    };

    const sendReadTime = () => {
      flushActiveTime();
      const secs   = activeSecsRef.current;
      const vid    = viewIdRef.current;
      if (secs > 0 && vid) {
        trackReadTime(article.id, vid, secs);
      }
      // Personal reading-history duration — the backend does $inc on
      // durationSeconds, so we must send only the NEW seconds since the
      // last report, not the running total (activeSecsRef is cumulative
      // and shared with trackReadTime above, so we track our own delta).
      if (currentUser) {
        const delta = secs - lastReportedPersonalSecsRef.current;
        if (delta > 0) {
          trackRead(article.id, delta);
          lastReportedPersonalSecsRef.current = secs;
        }
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        // Tab hidden — pause the clock and flush accumulated time.
        flushActiveTime();
        sendReadTime();
      } else {
        // Tab visible again — restart the clock.
        visibleSinceRef.current = Date.now();
      }
    };

    window.addEventListener("beforeunload", sendReadTime);
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.removeEventListener("beforeunload", sendReadTime);
      document.removeEventListener("visibilitychange", onVisibility);
      // Navigating away (SPA route change) — flush remaining active time.
      sendReadTime();
      // Reset guard so the next article is tracked fresh.
      pageViewTrackedRef.current = null;
    };
  // currentUser intentionally omitted — the ref guard handles one-shot guarantee.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [article?.id, loading, twitterPreparing]);
  // ── Twitter slot preparation and render observation ───────────────────────
  // Article-body slots are present in the article HTML before it is committed.
  // Live-update slots are rendered with the same pending classes by React. This
  // effect only flips their state; it never creates the first visible markup.
  useLayoutEffect(() => {
    if (!article) return;

    const page = articlePageRef.current;
    const articleBody = articleBodyRef.current;
    if (!page || !articleBody) {
      setTwitterPreparing(false);
      return;
    }

    // A non-live article without tweet slots never needs observation or the
    // widget script. Live articles keep observing so a tweet added by polling
    // can still receive its own loading state.
    if (!page.querySelector(".tweet-embed-slot") && !article.isLive) {
      setTwitterPreparing(false);
      return;
    }

    let cancelled = false;
    let observer: MutationObserver | null = null;
    let preparationTimer: number | null = null;
    let syncFrame: number | null = null;
    let refreshFrame: number | null = null;
    let preparationFinished = false;
    let scriptFailed = false;
    let newSlotNeedsRefresh = false;

    const trackedSlots = new WeakSet<HTMLElement>();

    const getSlots = () =>
      Array.from(page.querySelectorAll<HTMLElement>(".tweet-embed-slot"));
    const getBodySlots = () =>
      Array.from(articleBody.querySelectorAll<HTMLElement>(".tweet-embed-slot"));
    const isPending = (slot: HTMLElement) =>
      slot.classList.contains("tweet-embed-pending");
    const isFailed = (slot: HTMLElement) =>
      slot.classList.contains("tweet-embed-failed");
    const bodySlotsSettled = () => getBodySlots().every((slot) => !isPending(slot));

    const finishPreparation = () => {
      if (cancelled || preparationFinished) return;
      preparationFinished = true;
      if (preparationTimer !== null) {
        window.clearTimeout(preparationTimer);
        preparationTimer = null;
      }
      setTwitterPreparing(false);
    };

    const markReady = (slot: HTMLElement) => {
      if (cancelled || !slot.isConnected) return;
      if (!isPending(slot) && !isFailed(slot)) return;

      // An iframe is the only proof that Twitter actually rendered the post.
      // If Twitter retained the original blockquote beside its iframe, hide
      // only that raw copy; never hide the iframe.
      const iframe = slot.querySelector("iframe");
      const blockquote = slot.querySelector<HTMLElement>(
        "blockquote.twitter-tweet",
      );
      if (iframe && blockquote && !blockquote.contains(iframe)) {
        blockquote.classList.add("tweet-embed-original-hidden");
      }

      slot.classList.remove("tweet-embed-pending", "tweet-embed-failed");
      slot.removeAttribute("aria-busy");

      if (articleBody.contains(slot) && bodySlotsSettled()) {
        finishPreparation();
      }
    };

    const markFailed = (slot: HTMLElement) => {
      if (cancelled || !slot.isConnected || !isPending(slot)) return;
      slot.classList.remove("tweet-embed-pending");
      slot.classList.add("tweet-embed-failed");
      slot.removeAttribute("aria-busy");

      if (articleBody.contains(slot) && bodySlotsSettled()) {
        finishPreparation();
      }
    };

    const syncNow = () => {
      if (cancelled) return;

      getSlots().forEach((slot) => {
        if (!trackedSlots.has(slot)) {
          trackedSlots.add(slot);
          newSlotNeedsRefresh = true;
        }

        if (hasRenderedTwitterWidget(slot)) {
          // This also recovers a slot that was showing the fallback when a
          // slow/retried widget finally appears. The fallback is never final
          // while the observer is alive.
          if (isPending(slot) || isFailed(slot)) {
            markReady(slot);
          }
          return;
        }

        // Only an actual script-load failure shows the fallback. There is no
        // time-based failure: a slow tweet may keep loading and render later.
        if (scriptFailed && isPending(slot)) {
          markFailed(slot);
        }
      });

      if (newSlotNeedsRefresh) {
        newSlotNeedsRefresh = false;
        refreshWidgetsSoon();
      }

      if (bodySlotsSettled()) {
        finishPreparation();
      }
    };

    const scheduleSync = () => {
      if (cancelled || syncFrame !== null) return;
      syncFrame = window.requestAnimationFrame(() => {
        syncFrame = null;
        syncNow();
      });
    };

    const renderWidgets = () => {
      if (cancelled) return;
      prepareTwitterWidgetWidths(page);
      syncNow();
      if (getSlots().some((slot) => isPending(slot) || isFailed(slot))) {
        initializeTwitterWidgets(page);
      }
    };

    const handleScriptReady = () => {
      if (cancelled) return;
      // A retry/new script can become ready after a prior load error. Do not
      // keep treating later slots as failed just because of that old error.
      scriptFailed = false;
      renderWidgets();
    };

    const handleScriptFailure = () => {
      if (cancelled) return;
      scriptFailed = true;
      getSlots().forEach((slot) => {
        if (isPending(slot)) markFailed(slot);
      });
      finishPreparation();
    };

    const refreshWidgetsSoon = () => {
      if (cancelled || refreshFrame !== null) return;
      refreshFrame = window.requestAnimationFrame(() => {
        refreshFrame = null;
        if (cancelled) return;

        if (!twitterScriptPromiseRef.current) {
          const promise = loadTwitterWidgetScript(page);
          twitterScriptPromiseRef.current = promise;
          promise.then(handleScriptReady).catch(handleScriptFailure);
          return;
        }

        // If the script is still loading, its promise handler will render all
        // slots once it is ready. Once ready, initialize the newly added slots.
        prepareTwitterWidgetWidths(page);
        initializeTwitterWidgets(page);
      });
    };

    observer = new MutationObserver(scheduleSync);
    observer.observe(page, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["class", "style", "src", "id"],
    });

    // Catch tweets already rendered by a previous script load or auto-scan.
    syncNow();

    const initialBodySlots = getBodySlots();
    if (initialBodySlots.length > 0 && !bodySlotsSettled()) {
      const apiCompletedAt = articleApiCompletedAtRef.current ?? Date.now();
      const elapsed = Date.now() - apiCompletedAt;

      preparationTimer = window.setTimeout(() => {
        preparationTimer = null;
        // Pick up a render that completed after the last observer frame.
        syncNow();
        finishPreparation();
      }, Math.max(0, TWITTER_PRELOADER_TIMEOUT_MS - elapsed));
    } else {
      finishPreparation();
    }

    const scriptPromise = twitterScriptPromiseRef.current;
    if (scriptPromise || getSlots().length > 0) {
      const activePromise = scriptPromise ?? loadTwitterWidgetScript(page);
      twitterScriptPromiseRef.current = activePromise;
      activePromise
        .then(handleScriptReady)
        .catch(handleScriptFailure);
    }

    return () => {
      cancelled = true;

      if (preparationTimer !== null) window.clearTimeout(preparationTimer);
      if (syncFrame !== null) window.cancelAnimationFrame(syncFrame);
      if (refreshFrame !== null) window.cancelAnimationFrame(refreshFrame);
      observer?.disconnect();
    };
  }, [article]);

  // ── Fetch article ────────────────────────────────────────────────────────
  useEffect(() => {
    if (!articleId) {
      setArticle(null);
      setLiveUpdates([]);
      setTwitterPreparing(false);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    let isCurrentRequest = true;

    setLoading(true);
    setError(null);
    setArticle(null);
    setLiveUpdates([]);
    setTwitterPreparing(false);
    articleApiCompletedAtRef.current = null;
    twitterScriptPromiseRef.current = null;

    fetch(`${BASE}/news/${articleId}`, { signal: controller.signal })
      .then((r) => { if (!r.ok) throw new Error("not found"); return r.json(); })
      .then((raw) => {
        if (!isCurrentRequest) return;
        const normalized = normalizeArticle(raw);

        // Add the per-tweet slot markup before this HTML reaches React. This is
        // what guarantees the raw blockquote/link can never paint uncovered.
        const preparedContent = prepareArticleContent(normalized.content);
        normalized.content = preparedContent.html;

        const hasBodyTweets = preparedContent.tweetCount > 0;
        const hasLiveTweets = normalized.liveUpdates.some(
          (update) => Boolean(update.tweetUrl),
        );
        const shouldLoadTwitter =
          hasBodyTweets || hasLiveTweets || normalized.isLive;

        articleApiCompletedAtRef.current = Date.now();
        setTwitterPreparing(hasBodyTweets);

        // Start the singleton script as soon as the API identifies a tweet.
        // The article DOM is mounted in the same React batch; its slot markup is
        // already present, so an early auto-scan cannot expose a raw link.
        if (shouldLoadTwitter) {
          const scriptPromise = loadTwitterWidgetScript(undefined, false);
          twitterScriptPromiseRef.current = scriptPromise;
          // The article gate attaches the real fallback handler; this prevents
          // an unhandled rejection for live-only pages that do not mount it.
          void scriptPromise.catch(() => {
            // Failure is handled by the article-level fallback or ignored.
          });
        }

        setArticle(normalized);
        setLiveUpdates(normalized.liveUpdates);
        liveCountRef.current = normalized.liveUpdates.length;
      })
      .catch((err) => {
        if (!isCurrentRequest) return;
        if (err.name === "AbortError") return;
        setTwitterPreparing(false);
        setError("Article not found or unavailable.");
      })
      .finally(() => {
        if (!isCurrentRequest) return;
        setLoading(false);
      });

    return () => {
      isCurrentRequest = false;
      controller.abort();
    };
  }, [articleId]);

  // ── SEO Metadata ─────────────────────────────────────────────
useEffect(() => {
  if (!article) return;

  const meta = buildShareMeta({
    slug: article.slug ?? "",
    headline: article.headline,
    metaTitle: article.metaTitle,
    excerpt: article.excerpt,
    metaDescription: article.metaDescription,
    featuredImage: article.imageUrl,
  });

  // Page title
  document.title = meta.title;

  // Meta description
  const description = meta.description;

  let metaDescription = document.querySelector(
    'meta[name="description"]'
  ) as HTMLMetaElement | null;

  if (!metaDescription) {
    metaDescription = document.createElement("meta");
    metaDescription.name = "description";
    document.head.appendChild(metaDescription);
  }

  metaDescription.content = description;

  // Canonical URL
  let canonical = document.querySelector(
    'link[rel="canonical"]'
  ) as HTMLLinkElement | null;

  if (!canonical) {
    canonical = document.createElement("link");
    canonical.rel = "canonical";
    document.head.appendChild(canonical);
  }

  canonical.href = window.location.href;

  // Open Graph / Twitter meta tags (browser-side enhancement only;
  // social crawlers read the server-generated /share/news/:slug HTML).
  const setMeta = (name: string, content: string) => {
    let el = document.querySelector(`meta[property="${name}"]`) as
      | HTMLMetaElement
      | null;
    if (!el) {
      el = document.createElement("meta");
      el.setAttribute("property", name);
      document.head.appendChild(el);
    }
    el.content = content;
  };

  setMeta("og:type", "article");
  setMeta("og:title", meta.title);
  setMeta("og:description", description);
  setMeta("og:url", window.location.href);
  setMeta("og:site_name", "LocalNewz");
  if (meta.imageUrl) {
    setMeta("og:image", meta.imageUrl);
    setMeta("og:image:secure_url", meta.imageUrl);
    setMeta("og:image:alt", meta.title);
  }
  setMeta("twitter:card", "summary_large_image");
  setMeta("twitter:title", meta.title);
  setMeta("twitter:description", description);
  if (meta.imageUrl) {
    setMeta("twitter:image", meta.imageUrl);
  }

  // Cleanup when leaving article
  return () => {
    document.title = "LocalNewz";
  };
}, [article]);

  // ── Scroll to comment on hash ──────────────────────────────────────────────
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash) return;

    const isReply = hash.startsWith("#comment-reply-");
    const id = hash.replace(isReply ? "#comment-reply-" : "#comment-", "");
    if (!id) return;

    const tryScroll = () => {
      const el = document.getElementById(hash.slice(1));
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.add("cmt-highlight");
        setTimeout(() => el.classList.remove("cmt-highlight"), 2000);
      }
    };

    // Comments might not be loaded yet, so try a few times
    let attempts = 0;
    const interval = setInterval(() => {
      tryScroll();
      attempts++;
      if (attempts >= 10 || document.getElementById(hash.slice(1))) {
        clearInterval(interval);
      }
    }, 300);
    return () => clearInterval(interval);
  }, [article?.id, comments]);

  // ── Fetch recent news ────────────────────────────────────────────────────
  useEffect(() => {
    fetch(`${BASE}/news/recent?limit=6`)
      .then((r) => r.json())
      .then((d) => setRecentNews(d.news ?? []))
      .catch((err) => console.error("[Sidebar] Recent news fetch failed:", err));
  }, []);

  // ── Fetch related news ───────────────────────────────────────────────────
  useEffect(() => {
    if (!article?.categoryId || !article?.id) return;
    fetch(`${BASE}/news?categoryId=${article.categoryId}&limit=5&status=PUBLISHED`)
      .then((r) => r.json())
      .then(async(d) => {
        const filtered = (d.news ?? []).filter(
          (n: any) => String(n._id ?? n.id) !== String(article.id)
        );
        setRelatedNews(filtered.slice(0, 4));
        const adResponse = await getAdvertisementPool({
  cards: 1,
  strips: 1,
});

setAds(adResponse);
      })
      .catch((err) => console.error("[Sidebar] Related news fetch failed:", err));
  }, [article?.categoryId, article?.id]);

  // ── Live polling ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!article?.isLive || !articleId) return;
    const interval = setInterval(() => {
      fetch(`${BASE}/news/${articleId}`)
        .then((r) => r.json())
        .then((raw) => {
          const updates: LiveUpdate[] = Array.isArray(raw.liveUpdates) ? raw.liveUpdates : [];
          if (updates.length > liveCountRef.current) {
            setNewUpdateCount(updates.length - liveCountRef.current);
          }
          liveCountRef.current = updates.length;
          setLiveUpdates(updates);
        })
        .catch((err) => console.error("[Sidebar] Live polling failed:", err));
    }, 30_000);
    return () => clearInterval(interval);
  }, [article?.isLive, articleId]);


  // ── Fetch comments when article loads ────────────────────────────────────
  const loadComments = useCallback(async (newsId: string) => {
    setCommentsLoading(true);
    try {
      const data = await fetchComments(newsId);
      const mapped: CommentType[] = (data.comments ?? []).map((c: any) => ({
        id:         c.id,
        author:     c.author,
        avatar:     c.avatar,
        profilePic: c.profilePic,
        isVerified: c.isVerified,
        time:       formatTimeAgo(c.time),
        text:       c.text,
        likes:      c.likes,
        dislikes:   c.dislikes,
        userVote:   c.userVote,
        replies:    (c.replies ?? []).map((r: any) => ({
          id:         r.id,
          author:     r.author,
          avatar:     r.avatar,
          profilePic: r.profilePic,
          isVerified: r.isVerified,
          time:       formatTimeAgo(r.time),
          text:       r.text,
          likes:      r.likes,
          dislikes:   r.dislikes,
          userVote:   r.userVote,
          replies:    [],
        })),
      }));
      setComments(mapped);
    } catch {
      // silently ignore — show empty list
    } finally {
      setCommentsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (article?.id) loadComments(article.id);
  }, [article?.id, loadComments]);

  // ─── Handlers ──────────────────────────────────────────────────────────

  // UI share codes -> ShareLog schema's platform enum
  // ("whatsapp" | "facebook" | "twitter" | "linkedin" | "other").
  // ig/copy/native don't map to a specific network in the schema, so they
  // log as "other". Add a real WhatsApp button + map it here if you want
  // whatsapp to show up in Share Platforms.
  const SHARE_PLATFORM_MAP: Record<
  string,
  "whatsapp" | "facebook" | "twitter" | "linkedin" | "other"
> = {
  fb: "facebook",
  tw: "twitter",
  whatsapp: "whatsapp",
  copy: "other",
  native: "other",
};

  const handleShare = async (
  platform: "fb" | "tw" | "whatsapp" | "copy" | "native"
) => {
  const slug = article?.slug;

  if (!slug) return;

  // All public sharing uses the same public frontend-domain sharing URL.
  // Never the backend/API domain. WhatsApp and Copy Link share identical URLs.
  const shareUrl = getShareUrl(slug);

  if (platform === "fb") {
    window.open(
      `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
        shareUrl
      )}`,
      "_blank",
      "width=600,height=500"
    );
    return;
  }

  if (platform === "tw") {
    window.open(
      `https://twitter.com/intent/tweet?url=${encodeURIComponent(
        shareUrl
      )}&text=${encodeURIComponent(article?.headline ?? "")}`,
      "_blank",
      "width=600,height=500"
    );
    return;
  }

  if (platform === "whatsapp") {
    window.open(getWhatsAppShareUrl(slug, article?.headline ?? ""), "_blank");
    return;
  }

  if (platform === "copy") {
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Link copied!", { duration: 2500 });
    } catch {
      toast.error("Failed to copy link.", { duration: 2500 });
    }
    return;
  }

  if (platform === "native" && navigator.share) {
    navigator.share({ title: article?.headline, url: shareUrl });
  }

  // Personal share tracking (per logged-in site user)
  if (article && currentUser) {
    trackShare(article.id, SHARE_PLATFORM_MAP[platform] ?? "other");
  }
};

  const handlePollVote = async (updateId: string, optionId: string) => {
    try {
      if (!article) return;
      await votePoll(article.id, updateId, optionId);
      const response = await fetch(`${BASE}/news/${articleId}`);
      const data     = await response.json();
      setLiveUpdates(data.liveUpdates || []);
    } catch (err) {
      console.error(err);
    }
  };

  const scrollToLive = () => {
    liveRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    setNewUpdateCount(0);
  };

  // ── React (like/dislike) on a comment ────────────────────────────────────
  const handleVote = async (commentId: string, voteType: VoteType, isReply = false, parentId: string | null = null) => {
    if (!currentUser) { navigate("/login"); return; }
    if (!voteType) return;

    try {
      const result = await reactComment(commentId, voteType);

      const applyUpdate = (c: CommentType): CommentType => {
        if (c.id !== commentId) return c;
        return { ...c, likes: result.likes, dislikes: result.dislikes, userVote: result.userVote };
      };

      setComments((prev) =>
        prev.map((c) => {
          if (!isReply) return applyUpdate(c);
          if (c.id === parentId) return { ...c, replies: c.replies.map(applyUpdate) };
          return c;
        })
      );
    } catch {}
  };

  // ── Submit top-level comment ─────────────────────────────────────────────
  const handleCommentSubmit = async () => {
    const text = commentInputRef.current?.innerText?.trim() ?? "";

    if (!text) return;

    if (!currentUser) {
        openLogin();
        return;
    }

    setSubmitLoading(true);
    setCommentError(null);

    try {
      const authorNameToSend = currentUser?.name ?? "Guest";
      const data = await postComment(article!.id, text);
      const c    = data.comment;
      const newComment: CommentType = {
        id:         c?.id ?? Math.random().toString(36).substring(2, 9),
        author:     c?.author ?? authorNameToSend,
        avatar:     c?.avatar ?? "SI",
        profilePic: c?.profilePic ?? null,
        isVerified: c?.isVerified ?? false,
        time:       "Just now",
        text:       text,
        likes:      0,
        dislikes:   0,
        userVote:   null,
        replies:    [],
        userId:     c?.userId ?? currentUser?.id ?? "",
      };
      setComments((prev) => [newComment, ...prev]);
      if (commentInputRef.current) commentInputRef.current.innerHTML = "";
    } catch (err: any) {
      setCommentError(err.message ?? "Failed to post comment.");
    } finally {
      setSubmitLoading(false);
    }
  };

  // ── Submit reply ─────────────────────────────────────────────────────────
  const handleReplySubmit = async (parentId: string) => {
    const text = replyInputRef.current?.innerText?.trim() ?? "";
    if (!text) return;

    setReplyLoading(true);

    try {
      const data  = await postReply(parentId, article!.id, text);
      const r     = data.comment;
      const reply: CommentType = {
        id:         r?.id ?? Math.random().toString(36).substring(2, 9),
        author:     r?.author ?? (currentUser?.name || "Guest"),
        avatar:     r?.avatar ?? "SI",
        profilePic: r?.profilePic ?? null,
        isVerified: r?.isVerified ?? false,
        time:       "Just now",
        text:       text,
        likes:      0,
        dislikes:   0,
        userVote:   null,
        replies:    [],
        userId:     r?.userId ?? currentUser?.id ?? "",
      };
      setComments((prev) =>
        prev.map((c) =>
          c.id === parentId ? { ...c, replies: [...c.replies, reply] } : c
        )
      );
      setReplyingToId(null);
      if (replyInputRef.current) replyInputRef.current.innerHTML = "";
    } catch {}
    finally {
      setReplyLoading(false);
    }
  };

  // ── Delete own comment ───────────────────────────────────────────────────
  const handleDelete = async (commentId: string, isReply = false, parentId: string | null = null) => {
    if (!window.confirm("Delete this comment?")) return;
    try {
      await deleteComment(commentId);
      if (isReply && parentId) {
        setComments((prev) =>
          prev.map((c) =>
            c.id === parentId
              ? { ...c, replies: c.replies.filter((r) => r.id !== commentId) }
              : c
          )
        );
      } else {
        setComments((prev) => prev.filter((c) => c.id !== commentId));
      }
      toast.success("Comment deleted.");
    } catch {
      toast.error("Could not delete comment.");
    }
  };

  // ── Edit comment ───────────────────────────────────────────────────────────
  const handleEditStart = (comment: CommentType) => {
    setEditingCommentId(comment.id);
    setEditText(comment.text);
    setOpenMenuId(null);
  };

  const handleEditCancel = () => {
    setEditingCommentId(null);
    setEditText("");
  };

  const handleEditSave = async (commentId: string, isReply = false, parentId: string | null = null) => {
    const text = editText.trim();
    if (!text) return;

    setEditLoading(true);
    try {
      const data = await editComment(commentId, text);
      const updated = data.comment;

      const applyUpdate = (c: CommentType): CommentType => {
        if (c.id !== commentId) return c;
        return { ...c, text: updated.text };
      };

      setComments((prev) =>
        prev.map((c) => {
          if (!isReply) return applyUpdate(c);
          if (c.id === parentId) return { ...c, replies: c.replies.map(applyUpdate) };
          return c;
        })
      );

      setEditingCommentId(null);
      setEditText("");
    } catch (err: any) {
      toast.error(err.message ?? "Failed to edit comment.");
    } finally {
      setEditLoading(false);
    }
  };

  // ── Copy link to comment ───────────────────────────────────────────────────
  const handleCopyLink = async (commentId: string, isReply = false) => {
    const articleUrl = window.location.origin + window.location.pathname;
    const hash = isReply ? `#comment-reply-${commentId}` : `#comment-${commentId}`;
    const fullUrl = articleUrl + hash;

    try {
      await navigator.clipboard.writeText(fullUrl);
      toast.success("Link copied!");
    } catch {
      toast.error("Failed to copy link.");
    }
    setOpenMenuId(null);
  };

  // ── Loading / Error ───────────────────────────────────────────────────────
  if (!article) {
    return loading ? (
      <div>
        <Preloader />
      </div>
    ) : (
      <NotFound404 />
    );
  }

  if (error) {
    return <NotFound404 />;
  }

const totalComments = comments.length + comments.reduce((acc, c) => acc + c.replies.length, 0);

  // Determine display category - use the most specific category (subcategory if exists, else parent)
  const displayCategory = article.category?.name || article.parentCategory?.name || "";
  const showPreloader = loading || twitterPreparing;

  // ─── Render ───────────────────────────────────────────────────────────────
  return (
    <>
    <div
      className="article-page-wrapper"
      ref={articlePageRef}
      inert={showPreloader || undefined}
      aria-hidden={showPreloader || undefined}
    >
      {/* ── BREAKING BANNER ── */}
      {article.isBreaking && (
        <div className="breaking-banner">
          <Zap size={14} />
          <span className="breaking-label">BREAKING NEWS</span>
          <span className="breaking-text">{article.shortTitle ?? article.headline}</span>
        </div>
      )}

      <div className="article-container">
        <main className="article-main-content">

          {/* ── BREADCRUMB ── */}
          <div className="breadcrumb">
            <Link to="/" className="bc-link">होम</Link>

            {displayCategory && (
              <>
                <span className="bc-sep">/</span>

                {article.category?.slug || article.parentCategory?.slug ? (
                  <Link
                    to={`/category/${article.category?.slug || article.parentCategory?.slug}`}
                    className="bc-link"
                  >
                    {displayCategory}
                  </Link>
                ) : (
                  <span className="bc-link">{displayCategory}</span>
                )}
              </>
            )}

            <span className="bc-sep">/</span>

            <span className="bc-current">{article.headline}</span>
          </div>

          {/* ── BADGES ── */}
          <div className="badges-row">
            {article.isLive && (
              <span className="live-badge"><span className="live-dot-sm" /> LIVE</span>
            )}
            {article.isBreaking && (
              <span className="breaking-badge"><Zap size={10} /> BREAKING</span>
            )}
          </div>

          {/* ── HEADLINE ── */}
          <h1 className="article-headline">{article.headline}</h1>

          {article.excerpt && (
            <p className="article-subheadline">{article.excerpt}</p>
          )}

          {/* ── META ROW ── */}
          <div className="meta-row">
            <div className="meta-left">
              <span><User size={14} /> {article.author}</span>
              <span><Calendar size={14} /> {formatDate(article.publishedAt)}</span>
              {article.location && <span><MapPin size={14} /> {article.location}</span>}
            </div>
            <div className="meta-right">
              <span className="share-label"><Share2 size={14} /> Share:</span>
              <button className="share-btn fb"   onClick={() => handleShare("fb")}   title="Share on Facebook"><Facebook size={14} /></button>
              <button
  className="share-btn whatsapp"
  onClick={() => handleShare("whatsapp")}
  title="Share on WhatsApp"
>
  <FaWhatsapp size={15} />
</button>
              <button className="share-btn tw"   onClick={() => handleShare("tw")}   title="Share on X"><FaXTwitter size={14} /></button>
              <button className="share-btn copy" onClick={() => handleShare("copy")} title="Copy link"><Copy size={14} /></button>
            </div>
          </div>

          {/* ── HERO IMAGE ── */}
          {article.imageUrl && (
            <figure className="hero-figure">
              <img src={article.imageUrl} alt={article.headline} className="hero-image" />
              {(article.imageCaption || article.photoCredit) && (
                <figcaption className="hero-caption">
                  {article.imageCaption && <span>{article.imageCaption}</span>}
                  {article.photoCredit && (
                    <span className="photo-credit"><Camera size={18} /> {article.photoCredit}</span>
                  )}
                </figcaption>
              )}
            </figure>
          )}

          {/* ── ARTICLE BODY ── */}
          <ArticleBodyHtml html={article.content} bodyRef={articleBodyRef} />

          <div style={{ margin: "50px 0" }}>
  <Advertisement
    adData={ads.strips[0] ?? null}
  />
</div>

          {/* ── LIVE UPDATES ── */}
          {article.isLive && liveUpdates.length > 0 && (
            <div className="main-live-section" ref={liveRef} id="main-detailed-live-updates">
              <div className="main-live-header">
                <span className="main-live-dot" />
                <h2>LIVE UPDATES</h2>
                <span className="live-count-badge">{liveUpdates.length} updates</span>
              </div>
              <div className="main-live-timeline">
                {liveUpdates.map((update, index) => (
                  <div key={update.id ?? index} className="main-live-item">
                    <div className="main-live-time">
                      <Clock size={15} />
                      {update.timestamp ? formatLiveTime(update.timestamp) : update.time}
                      {update.isBreaking  && <span className="live-update-badge live-update-badge--breaking">BREAKING</span>}
                      {update.isHighlight && <span className="live-update-badge live-update-badge--highlight">HIGHLIGHT</span>}
                    </div>
                    <div className="main-live-content">
                      {update.title && <h4 className="live-update-title">{update.title}</h4>}
                      {update.text && update.text.replace(/<[^>]*>/g, "").trim() && (
                        <div className="live-update-text" dangerouslySetInnerHTML={{ __html: update.text }} />
                      )}
                      {update.imageUrl && (
                        <div className="live-update-image-wrap">
                          <img src={update.imageUrl} alt={update.imageCaption ?? ""} />
                          {(update.imageCaption || update.imageCredit) && (
                            <div className="live-update-caption">
                              {update.imageCaption}
                              {update.imageCredit && (
                                <span className="live-update-credit"><Camera size={18} /> {update.imageCredit}</span>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                      {update.tweetUrl && (
                        <LiveTweetSlot key={update.tweetUrl} url={update.tweetUrl} />
                      )}
                      {update.poll && <PollBlock update={update} onVote={handlePollVote} />}
                      {update.sourceUrl && (
                        <div className="live-update-source">
                          Source:{" "}
                          <a href={update.sourceUrl} target="_blank" rel="noopener noreferrer">
                            {update.sourceLabel ?? update.sourceUrl}
                          </a>
                        </div>
                      )}
                      {update.tags && update.tags.length > 0 && (
                        <div className="live-update-tags">
                          {update.tags.map((t) => <span key={t} className="live-update-tag">#{t}</span>)}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="cmt-input-box">
  <div
    ref={commentInputRef}
    className="cmt-textarea"
    contentEditable
    data-placeholder="Add comment..."
    suppressContentEditableWarning
  />

  {commentError && (
    <p style={{ color: "#e60000", fontSize: 13, marginTop: 6 }}>
      {commentError}
    </p>
  )}

  <div className="cmt-toolbar">
    <button
      className="cmt-submit"
      onClick={handleCommentSubmit}
      disabled={submitLoading}
    >
      {submitLoading ? "Posting..." : "Submit"}
    </button>
  </div>
</div>
          
           
<div>
            {/* ── Header ── */}
            <div className="cmt-header">
              <h3>
                Comments <span className="cmt-count">{totalComments}</span>
              </h3>
              <button className="cmt-sort">Most recent <ChevronDown size={14} /></button>
            </div>

            {/* ── Comment list ── */}
            {commentsLoading ? (
              <div style={{ padding: "24px 0", color: "#94a3b8", textAlign: "center", fontSize: 14 }}>
                Loading comments…
              </div>
            ) : (
              <div className="cmt-list">
                {comments.length === 0 && (
                  <p style={{ color: "#94a3b8", fontSize: 14, textAlign: "center", padding: "24px 0" }}>
                    No comments yet. Be the first to share your thoughts!
                  </p>
                )}

                {comments.map((comment) => (
                  <div key={comment.id} className="cmt-thread">
                    <div className="cmt-item" id={`comment-${comment.id}`}>
                      <div className="cmt-avatar">
                        {comment.profilePic ? (
                          <img src={comment.profilePic} alt={comment.author} style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }} />
                        ) : comment.avatar}
                      </div>

                      <div className="cmt-content">
                        <div className="cmt-meta">
                          <span className="cmt-author">
                            {comment.author}
                            {comment.isVerified && <span className="cmt-verified">✔</span>}
                          </span>
                          <span className="cmt-time">{comment.time}</span>
                        </div>

                        {/* Edit mode */}
                        {editingCommentId === comment.id ? (
                          <div className="cmt-edit-box">
                            <div
                              ref={commentInputRef}
                              className="cmt-textarea"
                              contentEditable
                              data-placeholder="Edit comment..."
                              suppressContentEditableWarning
                              onInput={(e) => setEditText(e.currentTarget.innerText)}
                              dangerouslySetInnerHTML={{ __html: editText }}
                            />
                            <div className="cmt-reply-actions">
                              <button className="cmt-cancel" onClick={handleEditCancel}>Cancel</button>
                              <button
                                className="cmt-submit"
                                disabled={editLoading || !editText.trim()}
                                onClick={() => handleEditSave(comment.id)}
                              >
                                {editLoading ? "Saving…" : "Save"}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="cmt-text">{comment.text}</div>
                        )}

                        <div className="cmt-actions">
                          {/* Like */}
                          <button
                            className={`cmt-action-btn ${comment.userVote === "like" ? "active" : ""}`}
                            onClick={() => handleVote(comment.id, "like")}
                          >
                            <ThumbsUp size={14} fill={comment.userVote === "like" ? "currentColor" : "none"} /> {comment.likes}
                          </button>

                          {/* Dislike */}
                          <button
                            className={`cmt-action-btn ${comment.userVote === "dislike" ? "active" : ""}`}
                            onClick={() => handleVote(comment.id, "dislike")}
                          >
                            <ThumbsDown size={14} fill={comment.userVote === "dislike" ? "currentColor" : "none"} /> {comment.dislikes}
                          </button>

                          {/* Reply */}
                          <button
                            className="cmt-action-btn cmt-reply-btn"
                            onClick={() => setReplyingToId(replyingToId === comment.id ? null : comment.id)}
                          >
                            <MessageSquare size={14} /> Reply
                          </button>

                          {/* More menu - only for logged-in users */}
                          {currentUser && (
                            <div className="cmt-menu-wrap">
                              <button
                                className="cmt-more-btn"
                                onClick={(e) => { e.stopPropagation(); setOpenMenuId(openMenuId === comment.id ? null : comment.id); }}
                              >
                                <MoreHorizontal size={14} />
                              </button>
                              {openMenuId === comment.id && (
                                <div className="cmt-dropdown">
                                  <button onClick={() => handleCopyLink(comment.id, false)}>
                                    <Copy size={14} /> Copy Link
                                  </button>
                                  {comment.userId === currentUser.id && (
                                    <>
                                      <button onClick={() => { handleEditStart(comment); }}>
                                        <Edit size={14} /> Edit
                                      </button>
                                      <button
                                        style={{ color: "#e60000" }}
                                        onClick={() => { setOpenMenuId(null); handleDelete(comment.id); }}
                                      >
                                        <Trash2 size={14} /> Delete
                                      </button>
                                    </>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Reply input box */}
                        {replyingToId === comment.id && (
                          <div className="cmt-reply-box">
                            <div
                              ref={replyInputRef}
                              className="cmt-textarea"
                              contentEditable
                              data-placeholder={`Replying to ${comment.author}...`}
                              suppressContentEditableWarning
                            />
                            <div className="cmt-reply-actions">
                              <button className="cmt-cancel" onClick={() => setReplyingToId(null)}>Cancel</button>
                              <button
                                className="cmt-submit"
                                disabled={replyLoading}
                                onClick={() => handleReplySubmit(comment.id)}
                              >
                                {replyLoading ? "Posting…" : "Reply"}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* ── Replies ── */}
                    {comment.replies.length > 0 && (
                      <div className="cmt-replies-container">
                        {comment.replies.map((reply) => (
                          <div key={reply.id} className="cmt-item" id={`comment-reply-${reply.id}`}>
                            <div className="cmt-avatar cmt-avatar-small">
                              {reply.profilePic ? (
                                <img src={reply.profilePic} alt={reply.author} style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }} />
                              ) : reply.avatar}
                            </div>

                            <div className="cmt-content">
                              <div className="cmt-meta">
                                <span className="cmt-author">
                                  {reply.author}
                                  {reply.isVerified && <span className="cmt-verified">✔</span>}
                                </span>
                                <span className="cmt-time">{reply.time}</span>
                              </div>

                              {/* Edit mode for reply */}
                              {editingCommentId === reply.id ? (
                                <div className="cmt-edit-box">
                                  <div
                                    ref={replyInputRef}
                                    className="cmt-textarea"
                                    contentEditable
                                    data-placeholder="Edit reply..."
                                    suppressContentEditableWarning
                                    onInput={(e) => setEditText(e.currentTarget.innerText)}
                                    dangerouslySetInnerHTML={{ __html: editText }}
                                  />
                                  <div className="cmt-reply-actions">
                                    <button className="cmt-cancel" onClick={handleEditCancel}>Cancel</button>
                                    <button
                                      className="cmt-submit"
                                      disabled={editLoading || !editText.trim()}
                                      onClick={() => handleEditSave(reply.id, true, comment.id)}
                                    >
                                      {editLoading ? "Saving…" : "Save"}
                                    </button>
                                  </div>
                                </div>
                              ) : (
                                <div className="cmt-text">{reply.text}</div>
                              )}

                              <div className="cmt-actions">
                                <button
                                  className={`cmt-action-btn ${reply.userVote === "like" ? "active" : ""}`}
                                  onClick={() => handleVote(reply.id, "like", true, comment.id)}
                                >
                                  <ThumbsUp size={14} fill={reply.userVote === "like" ? "currentColor" : "none"} /> {reply.likes}
                                </button>
                                <button
                                  className={`cmt-action-btn ${reply.userVote === "dislike" ? "active" : ""}`}
                                  onClick={() => handleVote(reply.id, "dislike", true, comment.id)}
                                >
                                  <ThumbsDown size={14} fill={reply.userVote === "dislike" ? "currentColor" : "none"} /> {reply.dislikes}
                                </button>
                                <button
                                  className="cmt-action-btn cmt-reply-btn"
                                  onClick={() => setReplyingToId(replyingToId === comment.id ? null : comment.id)}
                                >
                                  <MessageSquare size={14} /> Reply
                                </button>

                                {/* More menu - only for logged-in users */}
                                {currentUser && (
                                  <div className="cmt-menu-wrap">
                                    <button
                                      className="cmt-more-btn"
                                      onClick={(e) => { e.stopPropagation(); setOpenMenuId(openMenuId === reply.id ? null : reply.id); }}
                                    >
                                      <MoreHorizontal size={14} />
                                    </button>
                                    {openMenuId === reply.id && (
                                      <div className="cmt-dropdown">
                                        <button onClick={() => handleCopyLink(reply.id, true)}>
                                          <Copy size={14} /> Copy Link
                                        </button>
                                        {reply.userId === currentUser.id && (
                                          <>
                                            <button onClick={() => { handleEditStart(reply); }}>
                                              <Edit size={14} /> Edit
                                            </button>
                                            <button
                                              style={{ color: "#e60000" }}
                                              onClick={() => { setOpenMenuId(null); handleDelete(reply.id, true, comment.id); }}
                                            >
                                              <Trash2 size={14} /> Delete
                                            </button>
                                          </>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </main>

        {/* ── SIDEBAR ── */}
        <aside className="article-sidebar">

          {/* LIVE UPDATES WIDGET */}
          {article.isLive && liveUpdates.length > 0 && (
            <div className="sidebar-widget live-updates-widget">
              <div className="live-header">
                <span className="live-dot" />
                <h3 className="widget-title">LIVE UPDATES</h3>
                {newUpdateCount > 0 && (
                  <span className="new-update-badge">{newUpdateCount} new</span>
                )}
              </div>
              <div className="widget-divider" />
              <div className="live-list">
                {liveUpdates.slice(0, 4).map((update, index) => (
                  <div key={update.id ?? index} className="live-item" onClick={scrollToLive} style={{ cursor: "pointer" }}>
                    <span className="live-time">{update.timestamp ? formatLiveTime(update.timestamp) : update.time}</span>
                    <p className="live-text">
                      {(update.title || update.text?.replace(/<[^>]*>/g, "") || update.poll?.question || "Live Update").slice(0, 55)}
                    </p>
                  </div>
                ))}
              </div>
              <button className="live-view-all" onClick={scrollToLive}>
                View all updates <ArrowRight size={13} />
              </button>
            </div>
          )}

          {/* RECENT NEWS WIDGET */}
          {recentNews.length > 0 && (
            <div className="sidebar-widget">
              <h3 className="widget-title" style={{ color: "#0f172a" }}>Recent News</h3>
              <div className="widget-divider" />
              <div className="recent-news-list">
                {recentNews.slice(0, 5).map((item) => {
                  const itemId  = String(item._id ?? item.id ?? "");
                  const catName = typeof item.categoryId === "object" && item.categoryId?.name
                    ? item.categoryId.name
                    : item.categoryName ?? item.category;
                  return (
                    <Link key={itemId} to={`/article/${itemId}`} className="recent-news-item">
                      {item.featuredImage && (
                        <img src={item.featuredImage} alt={item.headline} className="recent-news-img" />
                      )}
                      <div className="recent-news-info">
                        <div className="recent-news-header">
                          <StatusBadge
                            articleType={item.articleType}
                            statusType={item.statusType}
                            variant="compact"
                          />
                          <span className="recent-news-category">{catName}</span>
                        </div>
                        <h4 className="recent-news-title">{item.shortTitle ?? item.headline}</h4>
                        <span className="recent-news-time"><Clock size={11} /> {formatDate(item.publishedAt)}</span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}


          

            
            {/* RELATED NEWS WIDGET */}
            {relatedNews.length > 0 && (
              <div className="sidebar-widget">
                <h3 className="widget-title" style={{ color: "#0f172a" }}>Related News</h3>
                <div className="widget-divider" />
                {relatedNews.map((item) => {
                  const itemId = String(item._id ?? item.id ?? "");
                  return (
                    <Link key={itemId} to={`/article/${itemId}`} className="related-news-item">
                      {item.featuredImage && (
                        <img
                          src={item.featuredImage}
                          alt={item.headline}
                          onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
                        />
                      )}
                      <div className="related-news-info">
                        <StatusBadge
                          articleType={item.articleType}
                          statusType={item.statusType}
                          variant="compact"
                        />
                        <h4>{item.shortTitle ?? item.headline}</h4>
                        <span>{formatDate(item.publishedAt)}</span>
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}

            {/* TAGS WIDGET */}
            {article.tags.length > 0 && (
              <div className="sidebar-widget">
                <h3 className="widget-title" style={{ color: "#0f172a" }}>
                  <Tag size={14} style={{ display: "inline", marginRight: 6 }} />Tags
                </h3>
                <div className="widget-divider" />
                <div className="tags-widget">
                  {article.tags.map((tag) => (
                    <Link key={tag} to={`/tag/${tag.toLowerCase().replace(/\s+/g, "-")}`} className="tag-item">
                      #{tag}
                    </Link>
                  ))}
                </div>
              </div>
            )}
          <Advertisement
  adData={ads.cards[0] ?? null}
  variant="card"
/>
        </aside>
      </div>
    </div>
    {showPreloader && <Preloader />}
    </>
  );
};

export default ArticleDetail;