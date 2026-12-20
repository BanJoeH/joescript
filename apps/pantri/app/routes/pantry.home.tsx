import { memo, useCallback, useLayoutEffect, useMemo, useRef, useSyncExternalStore } from "react";
import {
  Outlet,
  type ShouldRevalidateFunctionArgs,
  useLocation,
  useNavigate,
  useNavigation,
} from "react-router";
import type { Swiper as SwiperClass } from "swiper";
import { Swiper, SwiperSlide } from "swiper/react";

import { PullToRefreshScroll } from "~/components/pull-to-refresh-scroll";
import { RecipesListView } from "~/components/recipes/recipes-list-view";
import { ShoppingOfflineBanner } from "~/components/shopping/offline-banner";
import { ShoppingListView } from "~/components/shopping/shopping-list-view";
import { rememberHomeShopping, resolveHomeRecipes } from "~/lib/home-recipes-cache";
import { type HomeTab, useHomeTabPaneRef } from "~/lib/home-tab-scroll";
import { switchHomeTab, useHomeTab } from "~/lib/home-tab-switch";
import {
  loadOfflineShoppingSnapshot,
  writeSnapshotBaseAndApply,
} from "~/lib/offline/hydrate-shopping";
import { listRecipesFromSnapshot, writeRecipesSnapshot } from "~/lib/offline/recipes-snapshot";
import { deserializeShoppingRecipes } from "~/lib/offline/types";
import { pantryPath } from "~/lib/pantry-path";
import { useRememberedScroll } from "~/lib/scroll-memory";
import { shouldRevalidateShoppingLoaders } from "~/lib/shopping-local-merge";
import { useIsDesktop } from "~/lib/use-media-query";

import type { Route } from "./+types/pantry.home";

export { loader } from "./pantry.home.server";

export function shouldRevalidate(args: ShouldRevalidateFunctionArgs) {
  return shouldRevalidateShoppingLoaders(args);
}

export async function clientLoader(args: Route.ClientLoaderArgs) {
  const data = await loadHome(args);
  // Kept for a recipe opened from here, which shows at once with its "on list" count.
  rememberHomeShopping(data.pantryId, {
    shoppingRecipes: data.shoppingRecipes,
    oddBits: data.oddBits,
  });
  return data;
}
clientLoader.hydrate = true;

async function loadHome({ serverLoader, params }: Route.ClientLoaderArgs) {
  const pantryId = params.pantryId;
  try {
    const data = await serverLoader();
    try {
      const applied = await writeSnapshotBaseAndApply(pantryId, {
        shoppingRecipes: data.shoppingRecipes,
        oddBits: data.oddBits,
        regulars: data.regulars,
      });
      try {
        await writeRecipesSnapshot(pantryId, data.recipes);
      } catch {
        // Keep shopping hydrate even if recipes snapshot write fails.
      }
      return {
        ...data,
        shoppingRecipes: deserializeShoppingRecipes(applied.shoppingRecipes),
        oddBits: applied.oddBits,
        regulars: { items: applied.regulars, freshStartAt: applied.regularsFreshStartAt },
      };
    } catch {
      // Dehydrated/server data is still usable if snapshot persist fails.
      return data;
    }
  } catch (error) {
    const offline = await loadOfflineShoppingSnapshot(pantryId);
    if (!offline) throw error;
    const recipes = await listRecipesFromSnapshot(pantryId);
    return {
      shoppingRecipes: deserializeShoppingRecipes(offline.applied.shoppingRecipes),
      oddBits: offline.applied.oddBits,
      regulars: {
        items: offline.applied.regulars,
        freshStartAt: offline.applied.regularsFreshStartAt,
      },
      recipes,
      pantryId,
    };
  }
}

function HomeTabPane({
  tab,
  pantryId,
  children,
}: {
  tab: HomeTab;
  pantryId: string;
  children: React.ReactNode;
}) {
  const registerPane = useHomeTabPaneRef(tab);
  const rememberScroll = useRememberedScroll(`${pantryId}:home:${tab}`);
  const paneRef = useCallback(
    (node: HTMLDivElement | null) => {
      registerPane(node);
      rememberScroll(node);
    },
    [registerPane, rememberScroll],
  );

  return (
    <PullToRefreshScroll className="home-slide-scroll px-0.5 pb-2 max-md:pb-0" scrollRef={paneRef}>
      {children}
    </PullToRefreshScroll>
  );
}

type HomeTabData = {
  oddBits: Route.ComponentProps["loaderData"]["oddBits"];
  regulars: Route.ComponentProps["loaderData"]["regulars"];
  pantryId: string;
  recipes: ReturnType<typeof resolveHomeRecipes>;
  shoppingRecipes: Route.ComponentProps["loaderData"]["shoppingRecipes"];
};

const ShoppingTab = memo(function ShoppingTab({
  oddBits,
  pantryId,
  recipes,
  regulars,
  shoppingRecipes,
}: HomeTabData) {
  return (
    <HomeTabPane pantryId={pantryId} tab="shopping">
      {/* Full height (less the dock's room at the end, so a short list doesn't scroll),
          so Start shopping sits at the bottom even on a short list. */}
      <div className="flex min-h-[calc(100%-var(--fixed-bottom-bar,0px))] flex-col gap-3">
        <ShoppingOfflineBanner pantryId={pantryId} />
        <ShoppingListView
          oddBits={oddBits}
          pantryId={pantryId}
          pinnedRecipes={recipes.filter((recipe) => recipe.pinned)}
          recipes={shoppingRecipes}
          regulars={regulars}
        />
      </div>
    </HomeTabPane>
  );
});

const RecipesTab = memo(function RecipesTab({
  oddBits,
  pantryId,
  recipes,
  shoppingRecipes,
}: HomeTabData) {
  return (
    <HomeTabPane pantryId={pantryId} tab="recipes">
      <div className="flex flex-col gap-3">
        <ShoppingOfflineBanner pantryId={pantryId} />
        <RecipesListView
          oddBits={oddBits}
          pantryId={pantryId}
          recipes={recipes}
          shoppingRecipes={shoppingRecipes}
        />
      </div>
    </HomeTabPane>
  );
});

function useClientReady() {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

/** Desktop: recipes on the left and the Menu as a side panel, so adds show up at once. */
function HomeSplit(data: HomeTabData) {
  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)_400px] gap-8">
      <div className="flex min-h-0 flex-col">
        <RecipesTab {...data} />
      </div>
      <aside aria-label="Menu" className="flex min-h-0 flex-col">
        <ShoppingTab {...data} />
      </aside>
    </div>
  );
}

const HOME_TABS: HomeTab[] = ["shopping", "recipes"];

function HomeTabs({ activeIndex, ...data }: HomeTabData & { activeIndex: 0 | 1 }) {
  const clientReady = useClientReady();
  const desktop = useIsDesktop();
  const location = useLocation();
  const navigate = useNavigate();
  const navigation = useNavigation();
  const swiperRef = useRef<SwiperClass | null>(null);
  // Where the URL is heading: a navigation on its way, else where it is.
  const pathname = navigation.location?.pathname ?? location.pathname;
  // Swiper keeps the handlers it was given first: they read the latest values from here.
  const latest = useRef({ pathname, pantryId: data.pantryId, navigate });
  latest.current = { pathname, pantryId: data.pantryId, navigate };
  // Set while this component moves the swiper itself, to a tab that's already been chosen.
  const movingToChosenTab = useRef(false);

  const slideToTab = useCallback((index: number) => {
    const swiper = swiperRef.current;
    if (!swiper || swiper.activeIndex === index) return;
    movingToChosenTab.current = true;
    swiper.slideTo(index, 0);
    movingToChosenTab.current = false;
  }, []);

  useLayoutEffect(() => {
    slideToTab(activeIndex);
  }, [activeIndex, slideToTab]);

  if (desktop) return <HomeSplit {...data} />;

  if (!clientReady) {
    return activeIndex === 0 ? <ShoppingTab {...data} /> : <RecipesTab {...data} />;
  }

  return (
    <Swiper
      className="home-swiper"
      focusableElements="input[type=text], input[type=search], input[type=email], input[type=password], input[type=number], input:not([type]), textarea, select"
      initialSlide={activeIndex}
      onSlideChange={(swiper) => {
        if (movingToChosenTab.current) return;
        // A swipe: the dock and Start shopping follow at once.
        switchHomeTab(latest.current.pantryId, HOME_TABS[swiper.activeIndex]);
      }}
      onSlideChangeTransitionEnd={(swiper) => {
        if (movingToChosenTab.current) return;
        // The URL follows once the slide has landed, so the page's redraw for the new URL
        // doesn't stutter the slide. Compared with where the URL is heading: after two quick
        // swipes, the first one's URL may still be on its way to the other tab.
        const { pathname, pantryId, navigate } = latest.current;
        const nextPath = pantryPath(pantryId, HOME_TABS[swiper.activeIndex]);
        if (pathname !== nextPath) void navigate(nextPath);
      }}
      onSwiper={(swiper) => {
        swiperRef.current = swiper;
        slideToTab(activeIndex);
      }}
      slidesPerView={1}
      touchEventsTarget="container"
      touchStartPreventDefault={false}
    >
      <SwiperSlide>
        <ShoppingTab {...data} />
      </SwiperSlide>
      <SwiperSlide>
        <RecipesTab {...data} />
      </SwiperSlide>
    </Swiper>
  );
}

export default function PantryHomePage({ loaderData }: Route.ComponentProps) {
  const { shoppingRecipes, oddBits, regulars, recipes: loaderRecipes, pantryId } = loaderData;
  const recipes = useMemo(
    () => resolveHomeRecipes(pantryId, loaderRecipes),
    [pantryId, loaderRecipes],
  );
  // The tab showing: ahead of the URL while a switch is on its way (home-tab-switch).
  const activeIndex = useHomeTab(pantryId) === "recipes" ? 1 : 0;

  return (
    <>
      <div className="home-swiper-shell flex h-full min-h-0 min-w-0 w-full max-w-full flex-1 flex-col">
        <HomeTabs
          activeIndex={activeIndex}
          oddBits={oddBits}
          pantryId={pantryId}
          recipes={recipes}
          regulars={regulars}
          shoppingRecipes={shoppingRecipes}
        />
      </div>
      <div className="hidden" hidden>
        <Outlet />
      </div>
    </>
  );
}

export function meta(_args: Route.MetaArgs) {
  return [{ title: "Pantri" }];
}
