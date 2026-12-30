/**
 * @file /app/home/[id]/RightSection.tsx
 * @description 메인 대시보드의 오른쪽 섹션. 입장한 선수 목록(대기 명단)을 표시하고 관리합니다.
 * @author Treebird
 * @date 2024-07-16
 */
import { useEffect, useState } from "react";
import { ELEMENT_STYLE, type SajuResult } from "@/lib/sajuTypes";
import { ZODIAC_STYLE } from "@/lib/zodiac";

/**
 * RightSection 컴포넌트
 * @param {object} props - 컴포넌트 프로퍼티
 * @param {any[]} props.waitPlayerList - 대기 선수 목록 배열
 * @param {(id: number) => void} props.onExit - 선수 퇴장 처리 함수
 * @param {(player: any) => void} props.onPlayerClick - 선수 클릭(게임판에 추가) 처리 함수
 * @param {any[]} props.courts - 현재 코트 데이터 (선수 상태 표시에 사용)
 * @param {(criteria: string) => void} props.onSort - 정렬 기준 변경 함수
 * @param {string} props.currentSort - 현재 정렬 기준
 * @param {number} props.nameCharIndex - 이름 정렬 시 기준 글자 위치 (0: 첫번째 글자, 1: 두번째 글자)
 * @param {(player: any) => void} props.onEdit - 선수 정보 수정 모달 열기 함수
 * @param {(player: any) => void} props.onHistoryClick - 선수 경기 기록 모달 열기 함수
 * @param {Record<number, number>} props.gridEntryCounts - 선수별로 지금 대기 게임판에 올라가 있는 횟수
 */
export default function RightSection({
    waitPlayerList = [],
    onExit,
    onPlayerClick,
    courts = [],
    onSort,
    currentSort,
    nameCharIndex = 0,
    onEdit,
    onHistoryClick,
    gridEntryCounts = {},
}: {
    waitPlayerList?: any[];
    onExit?: (id: number) => void;
    onPlayerClick?: (player: any) => void;
    courts?: any[];
    onSort?: (criteria: string) => void;
    currentSort?: string;
    nameCharIndex?: number;
    onEdit?: (player: any) => void;
    onHistoryClick?: (player: any) => void;
    gridEntryCounts?: Record<number, number>;
}) {
    /** @type {Date} 현재 시간을 저장하는 상태. 1분마다 업데이트되어 경과 시간을 다시 계산합니다. */
    const [now, setNow] = useState(new Date());

    /** @type {number | null} 클릭되어 대기판으로 내려가는 애니메이션이 재생 중인 선수 id */
    const [exitingPlayerId, setExitingPlayerId] = useState<number | null>(null);
    // 애니메이션 재생 시간(ms). 이 시간이 지난 뒤에 실제 입장 처리(onPlayerClick)를 호출합니다.
    const EXIT_ANIMATION_MS = 220;

    /**
     * 1분마다 현재 시간을 업데이트하는 `useEffect`
     */
    useEffect(() => {
        const interval = setInterval(() => {
            setNow(new Date());
        }, 60000);

        // 컴포넌트 언마운트 시 인터벌 정리
        return () => clearInterval(interval);
    }, []);

    const getLastGameElapsedTime = (gameDatas: any[]) => {
        if (!gameDatas || !Array.isArray(gameDatas)) return "첫경기";
        const today = new Date().toDateString();
        const todayGames = gameDatas.filter((date) => new Date(date).toDateString() === today);

        if (todayGames.length === 0) return "첫경기";

        const lastGameTime = Math.max(...todayGames.map((d: any) => new Date(d).getTime()));
        const diff = now.getTime() - lastGameTime;
        const minutes = Math.floor(diff / (1000 * 60));
        return minutes < 1 ? "방금 전" : `${minutes}분 전`;
    };

    /**
     * 선수의 오늘 경기 횟수를 계산하는 함수
     * @param {any[]} gameDatas - 선수의 경기 날짜 기록 배열
     * @returns {number} 오늘 진행한 경기 수
     */
    const getTodayGameCount = (gameDatas: any[]) => {
        if (!gameDatas || !Array.isArray(gameDatas)) return 0;
        const today = new Date().toDateString();
        return gameDatas.filter((date) => new Date(date).toDateString() === today).length;
    };

    return (
        <div className="w-[30%] border p-4 bg-gray-100 flex flex-col h-full">
            <div className="flex justify-between items-center">
                <h1 className="text-xl font-bold shrink-0">입장 명단 ({waitPlayerList.length}명)</h1>
                <div className="flex space-x-1 text-xs">
                    <button
                        onClick={() => onSort?.("name")}
                        className={`px-2 py-1 rounded ${currentSort === "name" ? "bg-blue-600 text-white" : "bg-white text-gray-700 hover:bg-gray-200"}`}
                    >
                        이름
                    </button>
                    <button
                        onClick={() => onSort?.("grade")}
                        className={`px-2 py-1 rounded ${currentSort === "grade" ? "bg-blue-600 text-white" : "bg-white text-gray-700 hover:bg-gray-200"}`}
                    >
                        급수
                    </button>
                    <button
                        onClick={() => onSort?.("games")}
                        className={`px-2 py-1 rounded ${currentSort === "games" ? "bg-blue-600 text-white" : "bg-white text-gray-700 hover:bg-gray-200"}`}
                    >
                        경기
                    </button>
                    <button
                        onClick={() => onSort?.("participating")}
                        className={`px-2 py-1 rounded ${currentSort === "participating" ? "bg-blue-600 text-white" : "bg-white text-gray-700 hover:bg-gray-200"}`}
                    >
                        참여
                    </button>
                </div>
            </div>
            <div className="flex flex-col gap-2 mt-4 overflow-y-auto flex-1">
                {waitPlayerList.map((player, index) => {
                    // 선수가 현재 코트에서 게임 중인지 확인
                    const isPlaying = courts.some(
                        (court) =>
                            court &&
                            (court.p1?.id === player.id ||
                                court.p2?.id === player.id ||
                                court.p3?.id === player.id ||
                                court.p4?.id === player.id),
                    );

                    // 지금 대기 게임판에 이 선수가 올라가 있는 칸 수
                    const entryCount = gridEntryCounts[player.id] ?? 0;

                    // 게임 중이면 녹색 계열(4단계), 아니면서 대기판에 있으면 핑크 계열(4단계).
                    // 각 계열의 진하기는 "지금 대기판에 동시에 올라가 있는 칸 수"로 결정(칸 수가 많을수록 진하게).
                    const GREEN_SHADES = ["bg-green-300", "bg-green-400", "bg-green-500", "bg-green-600"];
                    const PINK_SHADES = ["bg-pink-200", "bg-pink-300", "bg-pink-400", "bg-pink-500"];

                    let bgClass = "bg-white";
                    if (isPlaying) {
                        bgClass = GREEN_SHADES[Math.min(entryCount, GREEN_SHADES.length - 1)];
                    } else if (entryCount > 0) {
                        bgClass = PINK_SHADES[Math.min(entryCount - 1, PINK_SHADES.length - 1)];
                    }
                    // 배경이 진한 색(4단계 중 뒤쪽 2단계)일 때는 글자를 밝은 색으로 바꿔 대비를 확보합니다.
                    const isDarkBg =
                        bgClass === "bg-green-500" ||
                        bgClass === "bg-green-600" ||
                        bgClass === "bg-pink-400" ||
                        bgClass === "bg-pink-500";

                    const isExiting = exitingPlayerId === player.id;

                    return (
                        <div
                            key={player.id}
                            // 선수의 상태(게임 중인지, 대기판에 올라가 있는지)에 따라 배경색을 다르게 표시
                            // 클릭하면 바로 사라지는 대신 아래로 내려가며 옅어지는 애니메이션을 보여준 뒤 실제로 처리합니다.
                            className={`relative p-2 rounded shadow flex justify-between items-center cursor-pointer transition-all duration-200 ease-in ${bgClass} ${
                                isExiting ? "opacity-0 translate-y-6" : "opacity-100 translate-y-0"
                            }`}
                            onClick={() => {
                                if (!onPlayerClick || isExiting) return;
                                setExitingPlayerId(player.id);
                                setTimeout(() => {
                                    onPlayerClick(player);
                                    setExitingPlayerId(null);
                                }, EXIT_ANIMATION_MS);
                            }}
                        >
                            <button
                                // 퇴장 버튼
                                className="absolute top-1 right-1 w-5 h-5 flex items-center justify-center bg-gray-200/50 hover:bg-red-100 rounded-full shadow-sm text-gray-500 hover:text-red-600 transition-colors"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onExit?.(player.id);
                                }}
                            >
                                <span className="text-xs font-bold">✕</span>
                            </button>
                            <div className="flex items-center gap-3">
                                {/* 선수 아바타 */}
                                <div className="w-16 h-16 rounded-full bg-gray-200 overflow-hidden flex-shrink-0">
                                    {player.avater ? (
                                        <img
                                            src={
                                                player.avater?.startsWith("https://imagedelivery.net/")
                                                    ? `${player.avater}/avatar`
                                                    : player.avater
                                            }
                                            alt={player.name}
                                            className="w-full h-full object-cover"
                                        />
                                    ) : (
                                        <div className="w-full h-full flex items-center justify-center text-gray-400 text-sm">
                                            No
                                        </div>
                                    )}
                                </div>
                                {/* 선수 정보 (이름, 마지막 게임 시간, 리그 참가 여부 등) */}
                                <div className="flex flex-col min-w-0 flex-1">
                                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                        <span
                                            className={`font-bold text-sm whitespace-nowrap ${
                                                isDarkBg ? "text-white" : player.gender === "woman" ? "text-pink-900" : "text-black"
                                            }`}
                                        >
                                            {player.name}
                                        </span>
                                        <span
                                            className={`text-sm whitespace-nowrap ${isDarkBg ? "text-white/90" : "text-gray-500"}`}
                                        >
                                            {getLastGameElapsedTime(player.gameDatas)}
                                        </span>
                                        {player.isJoinLeague && (
                                            <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-xs font-bold whitespace-nowrap">
                                                리그참가
                                            </span>
                                        )}
                                    </div>
                                    <span
                                        className={`text-sm whitespace-nowrap ${isDarkBg ? "text-white/90" : "text-gray-500"}`}
                                    >
                                        {player.age} • {player.grade}조 • {getTodayGameCount(player.gameDatas)}경기
                                    </span>
                                </div>
                            </div>
                            {(() => {
                                const saju = player.saju as SajuResult | null;
                                const hasBadges = !!(player.mbti || saju?.baseElement || saju?.zodiac);
                                if (!hasBadges) return null;
                                return (
                                    <div className="flex flex-col gap-1 items-end shrink-0 mx-2">
                                        {player.mbti && (
                                            <span className="flex items-center gap-0.5 bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded-full text-[10px] whitespace-nowrap">
                                                <span>🧠</span>
                                                <span className="font-semibold">{player.mbti}</span>
                                            </span>
                                        )}
                                        {saju?.baseElement && (
                                            <span className="flex items-center gap-0.5 bg-amber-50 text-amber-700 px-1.5 py-0.5 rounded-full text-[10px] whitespace-nowrap">
                                                <span>{ELEMENT_STYLE[saju.baseElement].emoji}</span>
                                                <span className="font-semibold">
                                                    {ELEMENT_STYLE[saju.baseElement].style}
                                                </span>
                                            </span>
                                        )}
                                        {saju?.zodiac && ZODIAC_STYLE[saju.zodiac] && (
                                            <span className="flex items-center gap-0.5 bg-purple-50 text-purple-700 px-1.5 py-0.5 rounded-full text-[10px] whitespace-nowrap">
                                                <span>{ZODIAC_STYLE[saju.zodiac].emoji}</span>
                                                <span className="font-semibold">{saju.zodiac}</span>
                                            </span>
                                        )}
                                    </div>
                                );
                            })()}
                            {/* 선수별 액션 버튼 (기록 보기, 수정) */}
                            <div className="flex flex-row gap-2 items-center justify-center pr-2">
                                <button
                                    // 경기 기록 보기 버튼
                                    className="w-8 h-8 flex items-center justify-center bg-white hover:bg-gray-100 rounded-full shadow text-gray-600 transition-colors"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onHistoryClick?.(player);
                                    }}
                                >
                                    <svg
                                        xmlns="http://www.w3.org/2000/svg"
                                        fill="none"
                                        viewBox="0 0 24 24"
                                        strokeWidth={1.5}
                                        stroke="currentColor"
                                        className="w-5 h-5"
                                    >
                                        <path
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            d="M8.25 6.75h12M8.25 12h12m-12 5.25h12M3.75 6.75h.007v.008H3.75V6.75zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zM3.75 12h.007v.008H3.75V12zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zM3.75 17.25h.007v.008H3.75v-.008zm.375 0a.375.375 0 11-.75 0 .375.375 0 01.75 0z"
                                        />
                                    </svg>
                                </button>
                                <button
                                    // 선수 정보 수정 버튼
                                    className="w-8 h-8 flex items-center justify-center bg-white hover:bg-gray-100 rounded-full shadow text-gray-600 transition-colors"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        onEdit?.(player);
                                    }}
                                >
                                    <svg
                                        xmlns="http://www.w3.org/2000/svg"
                                        fill="none"
                                        viewBox="0 0 24 24"
                                        strokeWidth={1.5}
                                        stroke="currentColor"
                                        className="w-5 h-5"
                                    >
                                        <path
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.324.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 011.37.49l1.296 2.247a1.125 1.125 0 01-.26 1.431l-1.003.827c-.293.24-.438.613-.431.992a6.759 6.759 0 010 .255c-.007.378.138.75.43.99l1.005.828c.424.35.534.954.26 1.43l-1.298 2.247a1.125 1.125 0 01-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.57 6.57 0 01-.22.128c-.331.183-.581.495-.644.869l-.213 1.28c-.09.543-.56.941-1.11.941h-2.594c-.55 0-1.02-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 01-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 01-1.369-.49l-1.297-2.247a1.125 1.125 0 01.26-1.431l1.004-.827c.292-.24.437-.613.43-.992a6.932 6.932 0 010-.255c.007-.378-.138-.75-.43-.99l-1.004-.828a1.125 1.125 0 01-.26-1.43l1.297-2.247a1.125 1.125 0 011.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.087.22-.128.332-.183.581-.495.644-.869l.214-1.281z"
                                        />
                                        <path
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            d="M15 12a3 3 0 11-6 0 3 3 0 016 0z"
                                        />
                                    </svg>
                                </button>
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}
