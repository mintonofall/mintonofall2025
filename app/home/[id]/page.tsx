"use client";

/**
 * @file /app/home/[id]/page.tsx
 * @description 클럽의 메인 대시보드 페이지입니다. 코트 현황, 대기열, 선수 목록 등을 관리합니다.
 * @author Treebird
 * @date 2024-07-16
 */
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
    getClub,
    pushWaitPlayerList,
    getWaitPlayerList,
    exitPlayer,
    resetWaitGames,
    getWaitGames,
    startMatch,
    createMatch,
    getMatchs,
    getMatch,
    deleteMatch,
    gameOneUp,
    oneGameDown,
    endMatch,
    updatePlayer,
    getPlayerMatches,
    createPlayer,
} from "@/lib/getUserGoHome";
import LeftTopSection from "./LeftTopSection";
import LeftBottomSection from "./LeftBottomSection";
import RightSection from "./RightSection";
import Loading from "./loading";
import GameResultModal from "./GameResultModal";
import EditPlayerModal from "./EditPlayerModal";
import PlayerHistoryModal from "./PlayerHistoryModal";
import AddPlayerModal from "./AddPlayerModal";
import { processBettingResult } from "./processBettingAction";
import { getMemberMessages, markMemberMessageRead } from "@/lib/memberMessage";

/** 대기 게임판의 줄 수(한 줄 = 게임시작 버튼 1칸 + 선수 4칸)와 전체 칸 수. */
const WAIT_GRID_ROWS = 5;
const WAIT_GRID_SIZE = WAIT_GRID_ROWS * 5;

/**
 * 한글 초성을 추출하기 위한 배열
 */
const CHO_HANGUL = [
    "ㄱ",
    "ㄲ",
    "ㄴ",
    "ㄷ",
    "ㄸ",
    "ㄹ",
    "ㅁ",
    "ㅂ",
    "ㅃ",
    "ㅅ",
    "ㅆ",
    "ㅇ",
    "ㅈ",
    "ㅉ",
    "ㅊ",
    "ㅋ",
    "ㅌ",
    "ㅍ",
    "ㅎ",
];

/**
 * 문자열에서 초성을 추출하는 함수
 * @param {string} str - 초성을 추출할 문자열
 * @returns {string} 추출된 초성 문자열
 */
const getChosung = (str: string) => {
    let result = "";
    for (let i = 0; i < str.length; i++) {
        const code = str.charCodeAt(i) - 44032;
        if (code > -1 && code < 11172) {
            result += CHO_HANGUL[Math.floor(code / 588)];
        } else {
            result += str.charAt(i);
        }
    }
    return result;
};

/**
 * 클럽의 메인 대시보드 페이지 컴포넌트
 * @param {object} props - 컴포넌트 프로퍼티
 * @param {Promise<{ id: string }>} props.params - URL 파라미터로 전달된 클럽 ID
 */
export default function TestPage({ params }: { params: Promise<{ id: string }> }) {
    // --- 상태 관리 (State Management) ---

    /** @type {any[]} 클럽에 등록된 전체 선수 목록 */
    const [players, setPlayers] = useState<any[]>([]);
    /** @type {boolean} 전체 선수 목록 팝업 표시 여부 */
    const [showPlayerList, setShowPlayerList] = useState(false);
    /** @type {string} 전체 선수 목록 검색어 */
    const [searchTerm, setSearchTerm] = useState("");
    /** @type {number[]} 전체 선수 목록에서 체크박스로 선택된 선수 id 목록 */
    const [selectedPlayerIds, setSelectedPlayerIds] = useState<number[]>([]);
    /** @type {string | null} 띄어쓰기 자동 선택 결과를 알려주는 안내 문구.
     * 모바일에서 키보드가 화면 절반을 가려 목록이 안 보일 때도 선택 결과를 확인할 수 있도록
     * 검색창 바로 아래(키보드 위쪽)에 잠깐 표시됩니다. */
    const [searchFeedback, setSearchFeedback] = useState<string | null>(null);
    const searchFeedbackTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    /** 안내 문구를 잠깐 띄웠다가 자동으로 지웁니다. */
    const showSearchFeedback = (message: string) => {
        if (searchFeedbackTimeoutRef.current) clearTimeout(searchFeedbackTimeoutRef.current);
        setSearchFeedback(message);
        searchFeedbackTimeoutRef.current = setTimeout(() => setSearchFeedback(null), 1800);
    };
    /** @type {any[]} 현재 입장한 대기 선수 목록 */
    const [waitPlayerList, setWaitPlayerList] = useState<any[]>([]);
    /** @type {boolean} 데이터 로딩 상태 */
    const [isLoading, setIsLoading] = useState(true);
    const [isRefreshing, setIsRefreshing] = useState(false);
    /** @type {number | null} 대기 게임판에서 선택된 셀의 인덱스 */
    const [selectedCell, setSelectedCell] = useState<number | null>(1);
    /** @type {(any | null)[]} 25칸의 대기 게임판 데이터. 각 셀에는 선수 정보 또는 null이 저장됩니다. */
    const [gridData, setGridData] = useState<(any | null)[]>(Array(WAIT_GRID_SIZE).fill(null));
    /** @type {Record<number, number>} 선수별로 지금 대기 게임판에 올라가 있는 횟수 (입장 명단 색 표시에 사용) */
    const gridEntryCounts = useMemo(() => {
        const counts: Record<number, number> = {};
        gridData.forEach((p) => {
            if (p) counts[p.id] = (counts[p.id] ?? 0) + 1;
        });
        return counts;
    }, [gridData]);
    /** @type {number} 클럽의 총 코트 수 */
    const [howManyCourts, setHowManyCourts] = useState<number>(0);
    /** @type {number} 다음 게임이 배정될 코트 인덱스 (0-based) */
    const [courtPointer, setCourtPointer] = useState<number>(0);
    /** @type {any[]} 현재 게임이 진행 중인 코트 목록 */
    const [courts, setCourts] = useState<any[]>([]);
    /** @type {any[]} 클럽의 모든 경기 기록 */
    const [matches, setMatches] = useState<any[]>([]);
    /** @type {string} 대기 명단 정렬 기준 */
    const [sortCriteria, setSortCriteria] = useState("enterTime");
    /** @type {"asc" | "desc"} 대기 명단 정렬 방향 */
    const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
    /** @type {number} 이름 정렬 시 기준으로 삼는 글자 위치 (0: 첫번째 글자, 1: 두번째 글자). "이름" 버튼을 누를 때마다 번갈아 전환됩니다. */
    const [nameCharIndex, setNameCharIndex] = useState(0);
    /** @deprecated 현재 사용되지 않는 상태 */
    const [selectedPlayers, setSelectedPlayers] = useState<string[]>([]);
    /** @type {{ isOpen: boolean; courtIndex: number | null }} 경기 결과 입력 모달 상태 */
    const [gameResultModal, setGameResultModal] = useState<{ isOpen: boolean; courtIndex: number | null }>({
        isOpen: false,
        courtIndex: null,
    });
    /** @type {{ isOpen: boolean; player: any | null }} 선수 정보 수정 모달 상태 */
    const [editModal, setEditModal] = useState<{ isOpen: boolean; player: any | null }>({
        isOpen: false,
        player: null,
    });
    /** @type {{ isOpen: boolean; player: any | null }} 선수 경기 기록 모달 상태 */
    const [historyModal, setHistoryModal] = useState<{ isOpen: boolean; player: any | null }>({
        isOpen: false,
        player: null,
    });
    /** @type {boolean} 신규 선수 추가 모달 상태 */
    const [addModalOpen, setAddModalOpen] = useState(false);
    /** @type {number} 현재 클럽 ID */
    const [clubId, setClubId] = useState<number>(0);
    /** @type {boolean} QR 코드 모달 표시 여부 */
    const [showQRModal, setShowQRModal] = useState(false);
    /** @type {boolean | null} 화면 가로 해상도 1028 이하 여부 */
    const [isScreenTooSmall, setIsScreenTooSmall] = useState<boolean | null>(null);
    /** @type {boolean} 해상도 경고 무시 여부 */
    const [forceShowMain, setForceShowMain] = useState(false);
    /** @type {any[]} 클럽 멤버가 보낸 미확인 요청 메시지 목록 */
    const [memberMessages, setMemberMessages] = useState<any[]>([]);
    /** @type {boolean} 요청 메시지 목록 모달 표시 여부 */
    const [showMessagesModal, setShowMessagesModal] = useState(false);

    // --- 데이터 로딩 및 초기화 (Data Loading & Initialization) ---

    /**
     * 컴포넌트 마운트 시 URL 파라미터에서 클럽 ID를 추출하여 상태에 설정합니다.
     */
    useEffect(() => {
        const getParams = async () => {
            const resolvedParams = await params;
            setClubId(Number(resolvedParams.id));
        };
        getParams();
    }, [params]);

    /**
     * clubId가 설정되면 서버로부터 클럽의 모든 데이터를 가져와 상태를 초기화합니다.
     * (클럽 정보, 선수 목록, 대기열, 코트 현황 등)
     */
    const fetchData = async () => {
        if (!clubId) return;
        console.log("fetched data");

        // 병렬로 데이터 가져오기
        const data = await getClub(clubId);
        const matchData = await getMatchs(clubId);
        console.log(matchData);
        const gameBoardData = await getMatch(clubId);
        setMatches(Array.isArray(matchData) ? matchData : []);

        // 클럽 기본 정보 설정
        setHowManyCourts(data?.howManyCourts || 0);
        const latestPlayers = data?.players || [];
        setPlayers(latestPlayers);

        // 대기 선수 목록 및 대기 게임판 정보 가져오기
        const waitData = await getWaitPlayerList(clubId);
        const waitGameData = await getWaitGames(clubId);

        setWaitPlayerList(
            waitData.map((item) => {
                const gameData = waitGameData?.find((g: any) => g.playerid === item.Playerid);
                return { ...item.player, clickedTime: gameData ? gameData.updateTime : item.enterDate };
            }),
        );

        // 대기 게임판(gridData) 상태 설정
        const newGridData = Array(WAIT_GRID_SIZE).fill(null);
        if (waitGameData && Array.isArray(waitGameData)) {
            waitGameData.forEach((game: any) => {
                if (game.point !== null && game.point >= 0 && game.point < WAIT_GRID_SIZE) {
                    const player = latestPlayers.find((p: any) => p.id === game.playerid);
                    if (player) {
                        newGridData[game.point] = { ...player, isSaved: true };
                    }
                }
            });
        }
        setGridData(newGridData);

        // 코트(courts) 상태 설정
        const initialCourts = Array(data?.howManyCourts || 0).fill(null);
        if (gameBoardData && Array.isArray(gameBoardData)) {
            gameBoardData.forEach((match: any) => {
                if (match.CourtNumber > 0 && match.CourtNumber <= initialCourts.length) {
                    const p1 = latestPlayers.find((p: any) => p.id === match.player1id);
                    const p2 = latestPlayers.find((p: any) => p.id === match.player2id);
                    const p3 = latestPlayers.find((p: any) => p.id === match.player3id);
                    const p4 = latestPlayers.find((p: any) => p.id === match.player4id);

                    if (match.gameid && match.gameid !== "0" && p1) {
                        initialCourts[match.CourtNumber - 1] = {
                            p1,
                            p2,
                            p3,
                            p4,
                            gameId: match.gameid,
                            startTime: match.updateTime,
                        };
                    }
                }
            });
        }
        setCourts(initialCourts);

        // 다음 게임이 들어갈 코트(courtPointer)와 선택될 셀(selectedCell)의 초기 위치 계산
        let nextEmptyCourt = 0;
        for (let i = 0; i < initialCourts.length; i++) {
            if (!initialCourts[i]) {
                nextEmptyCourt = i;
                break;
            }
        }
        setCourtPointer(nextEmptyCourt);

        let firstEmptyIndex = 0;
        while (firstEmptyIndex < WAIT_GRID_SIZE && (firstEmptyIndex % 5 === 0 || newGridData[firstEmptyIndex])) {
            firstEmptyIndex++;
        }
        setSelectedCell(firstEmptyIndex < WAIT_GRID_SIZE ? firstEmptyIndex : 1);

        console.log(data);
        setIsLoading(false);
    };

    /**
     * 새로고침 버튼 클릭 시 최신 데이터를 다시 불러옵니다.
     */
    const handleManualRefresh = async () => {
        setIsRefreshing(true);
        try {
            await fetchData();
        } finally {
            setIsRefreshing(false);
        }
    };

    useEffect(() => {
        fetchData();
    }, [clubId]);

    useEffect(() => {
        // 안드로이드 크롬 등 모바일 브라우저에서 화면을 아래로 당겨서 새로고침하는 동작을 막습니다.
        document.body.style.overscrollBehaviorY = "none";
        if (document.documentElement) {
            document.documentElement.style.overscrollBehaviorY = "none";
        }
        return () => {
            document.body.style.overscrollBehaviorY = "auto";
            if (document.documentElement) {
                document.documentElement.style.overscrollBehaviorY = "auto";
            }
        };
    }, []);

    useEffect(() => {
        const checkScreenSize = () => {
            setIsScreenTooSmall(window.innerWidth <= 1027);
        };
        checkScreenSize();
        window.addEventListener("resize", checkScreenSize);
        return () => window.removeEventListener("resize", checkScreenSize);
    }, []);

    /**
     * 클럽 멤버가 보낸 요청 메시지를 주기적으로 가져옵니다.
     */
    useEffect(() => {
        if (!clubId) return;
        const fetchMessages = async () => {
            try {
                const messages = await getMemberMessages(clubId);
                setMemberMessages(messages || []);
            } catch (error) {
                console.error("요청 메시지를 가져오는 중 오류가 발생했습니다:", error);
            }
        };
        fetchMessages();
        const intervalId = setInterval(fetchMessages, 10000);
        return () => clearInterval(intervalId);
    }, [clubId]);

    /**
     * 요청 메시지를 확인 처리합니다. (목록에서 지우지 않고 읽음 표시만 합니다)
     */
    const handleMarkMessageRead = async (id: number) => {
        setMemberMessages((prev) => prev.map((m) => (m.id === id ? { ...m, isRead: true } : m)));
        try {
            await markMemberMessageRead(id);
        } catch (error) {
            console.error("요청 메시지 확인 처리 중 오류가 발생했습니다:", error);
        }
    };

    // --- 이벤트 핸들러 (Event Handlers) ---

    /**
     * 대기 명단에서 선수를 퇴장시키는 핸들러
     * @param {number} playerId - 퇴장시킬 선수의 ID
     */
    const handleExit = async (playerId: number) => {
        setWaitPlayerList((prev) => prev.filter((p) => p.id !== playerId));
        await exitPlayer(playerId, clubId);
    };

    /**
     * 선수(들)를 대기 명단에 입장시키는 헬퍼 함수. 단일/다중 입장에서 공통으로 사용합니다.
     * @param {any[]} playersToEnter - 입장시킬 선수 배열
     */
    const enterPlayers = (playersToEnter: any[]) => {
        const alreadyEntered = playersToEnter.filter((player) => waitPlayerList.some((p) => p.id === player.id));
        const newPlayers = playersToEnter.filter((player) => !waitPlayerList.some((p) => p.id === player.id));

        if (alreadyEntered.length > 0) {
            alert(`이미 입장한 선수입니다: ${alreadyEntered.map((p) => p.name).join(", ")}`);
        }
        if (newPlayers.length === 0) return;

        setWaitPlayerList((prev) => [
            ...newPlayers.map((player) => ({ ...player, clickedTime: new Date() })),
            ...prev,
        ]);
        newPlayers.forEach((player) => pushWaitPlayerList(player.id, clubId));
    };

    /**
     * 대기 명단의 정렬 기준을 변경하는 핸들러
     * @param {string} criteria - 정렬 기준 ('name', 'grade', 'games', 'participating', 'enterTime')
     */
    const handleSort = (criteria: string) => {
        if (criteria === "participating") {
            setSortCriteria(criteria);
            return;
        }
        if (criteria === "name") {
            if (sortCriteria === "name") {
                // 이름 정렬을 다시 누르면 첫번째 글자 기준과 두번째 글자 기준을 번갈아 전환합니다.
                setNameCharIndex((prev) => (prev === 0 ? 1 : 0));
            } else {
                setSortCriteria("name");
                setNameCharIndex(0);
            }
            return;
        }
        if (sortCriteria === criteria) {
            setSortDirection((prev) => (prev === "asc" ? "desc" : "asc"));
        } else {
            setSortCriteria(criteria);
            setSortDirection("asc");
        }
    };

    /**
     * 선수의 오늘 경기 수를 계산하는 헬퍼 함수
     * @param {any[]} gameDatas - 선수의 경기 기록 날짜 배열
     * @returns {number} 오늘 진행한 경기 수
     */
    const getTodayGameCount = (gameDatas: any[]) => {
        if (!gameDatas || !Array.isArray(gameDatas)) return 0;
        const today = new Date().toDateString();
        return gameDatas.filter((date) => new Date(date).toDateString() === today).length;
    };

    /**
     * 정렬 기준에 따라 대기 명단을 정렬합니다.
     * useMemo를 사용하여 waitPlayerList, sortCriteria, sortDirection이 변경될 때만 재계산합니다.
     * @returns {any[]} 정렬된 대기 선수 목록
     */
    const sortedWaitPlayerList = useMemo(() => {
        const list = [...waitPlayerList];
        const direction = sortDirection === "asc" ? 1 : -1;
        switch (sortCriteria) {
            case "name":
                return list.sort((a, b) => {
                    const charA = a.name?.[nameCharIndex] ?? "";
                    const charB = b.name?.[nameCharIndex] ?? "";
                    return charA.localeCompare(charB) || a.name.localeCompare(b.name);
                });
            case "grade":
                const gradeOrder: { [key: string]: number } = { S: 0, A: 1, B: 2, C: 3, D: 4, E: 5 };
                return list.sort((a, b) => ((gradeOrder[a.grade] ?? 99) - (gradeOrder[b.grade] ?? 99)) * direction);
            case "games":
                return list.sort(
                    (a, b) => (getTodayGameCount(a.gameDatas) - getTodayGameCount(b.gameDatas)) * direction,
                );
            case "participating":
                return list.sort((a, b) => {
                    const aInCourt = courts.some(
                        (c) => c && (c.p1?.id === a.id || c.p2?.id === a.id || c.p3?.id === a.id || c.p4?.id === a.id),
                    );
                    const bInCourt = courts.some(
                        (c) => c && (c.p1?.id === b.id || c.p2?.id === b.id || c.p3?.id === b.id || c.p4?.id === b.id),
                    );
                    const aInGrid = gridData.some((p) => p && p.id === a.id);
                    const bInGrid = gridData.some((p) => p && p.id === b.id);

                    const getScore = (inCourt: boolean, inGrid: boolean) => {
                        if (inGrid) return 2; // 연한 녹색 (우선순위 높음)
                        if (inCourt) return 1; // 진한 녹색
                        return 0; // 배경색 없음
                    };
                    return getScore(aInCourt, aInGrid) - getScore(bInCourt, bInGrid);
                });
            case "enterTime":
            default:
                return list;
        }
    }, [waitPlayerList, sortCriteria, sortDirection, nameCharIndex, courts, gridData]);

    /**
     * 대기 명단(RightSection)에서 선수를 클릭했을 때, 대기 게임판(LeftBottomSection)에 추가하는 핸들러
     * @param {any} player - 선택된 선수 정보
     */
    const handlePlayerSelect = async (player: any) => {
        if (selectedCell === null) return;

        const updatedPlayer = {
            ...player,
            isSaved: false,
        };

        // 그리드 데이터에 선수 추가
        const newGridData = [...gridData];
        newGridData[selectedCell] = updatedPlayer;
        setGridData(newGridData);

        // 대기 명단에서 선수의 클릭 시간을 업데이트하여 순서를 조정
        setWaitPlayerList((prev) => {
            const newList = prev.filter((p) => p.id !== player.id);
            return [...newList, { ...player, clickedTime: new Date() }];
        });

        // 다음 비어있는 셀을 찾아 selectedCell로 설정
        let nextCell = selectedCell + 1; // 현재 셀 다음부터 탐색 시작
        while (nextCell < WAIT_GRID_SIZE && (nextCell % 5 === 0 || newGridData[nextCell])) {
            nextCell++;
        }

        if (nextCell < WAIT_GRID_SIZE) {
            setSelectedCell(nextCell);
        } else {
            // 끝까지 탐색했는데 빈 셀이 없으면 처음부터 다시 탐색
            let nextEmpty = 1;
            while (nextEmpty < WAIT_GRID_SIZE && (nextEmpty % 5 === 0 || newGridData[nextEmpty])) {
                nextEmpty++;
            }
            setSelectedCell(nextEmpty < WAIT_GRID_SIZE ? nextEmpty : 1);
        }

        const waitGameList = newGridData
            .map((p, index) => (p ? { point: index, playerid: p.id, clubid: clubId } : null))
            .filter((p) => p !== null);
        // DB에 현재 대기 게임판 상태 저장
        await resetWaitGames(clubId, waitGameList);

        setGridData((prev) => {
            const newData = [...prev];
            // DB 저장 후 isSaved 상태를 true로 변경 (UI에서 삭제 버튼 표시용)
            if (newData[selectedCell]) {
                newData[selectedCell] = { ...newData[selectedCell], isSaved: true };
            }
            return newData;
        });
    };

    /**
     * '게임 시작' 버튼 클릭 핸들러
     * @param {number} startIndex - 게임을 시작할 행의 시작 인덱스 (0, 5, 10, ...)
     */
    const handleGameStart = async (startIndex: number) => {
        const p1 = gridData[startIndex + 1];
        const p2 = gridData[startIndex + 2];
        const p3 = gridData[startIndex + 3];
        const p4 = gridData[startIndex + 4];

        if (!p1 || !p2 || !p3 || !p4) {
            alert("4명을 채워주세요");
            return;
        }

        // 게임에 참여할 선수들이 이미 다른 코트에서 게임 중인지 확인
        const newPlayers = [p1, p2, p3, p4];
        for (const player of newPlayers) {
            const playingCourtIndex = courts.findIndex(
                (court) =>
                    court &&
                    (court.p1?.id === player.id ||
                        court.p2?.id === player.id ||
                        court.p3?.id === player.id ||
                        court.p4?.id === player.id),
            );

            if (playingCourtIndex !== -1) {
                alert(`${player.name} 선수가 ${playingCourtIndex + 1}번 코트에 들어가 있습니다.`);
                return;
            }
        }

        // 목표 코트가 비어있는지 확인
        if (courts[courtPointer]) {
            alert("해당 코트가 비어있지 않습니다.");
            return;
        }

        // 고유한 게임 ID 생성
        const gameId =
            typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
                ? crypto.randomUUID()
                : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
                      const r = (Math.random() * 16) | 0;
                      const v = c === "x" ? r : (r & 0x3) | 0x8;
                      return v.toString(16);
                  });
        const targetCourtIndex = courtPointer;

        // UI를 먼저 업데이트 (Optimistic Update)
        setCourts((prev) => {
            const newCourts = [...prev];
            newCourts[targetCourtIndex] = { p1, p2, p3, p4, gameId, isLoading: true, startTime: new Date() };

            let nextEmpty = -1;
            for (let i = 0; i < newCourts.length; i++) {
                if (!newCourts[i]) {
                    nextEmpty = i;
                    break;
                }
            }
            if (nextEmpty !== -1) {
                setTimeout(() => setCourtPointer(nextEmpty), 0);
            }
            return newCourts;
        });

        // 게임 시작한 줄을 대기 게임판에서 제거하고, 그 아래 줄들을 한 줄씩 그대로 위로 당깁니다.
        const startedRow = Math.floor(startIndex / 5);
        const totalRows = WAIT_GRID_ROWS;
        const newGridData = Array(WAIT_GRID_SIZE).fill(null);

        // 시작된 줄보다 위에 있는 줄들은 그대로 유지합니다.
        for (let r = 0; r < startedRow; r++) {
            for (let c = 1; c <= 4; c++) {
                newGridData[r * 5 + c] = gridData[r * 5 + c];
            }
        }

        // 시작된 줄부터는 바로 아래 줄의 내용을 그대로 한 줄씩 당겨옵니다.
        for (let r = startedRow; r < totalRows; r++) {
            const sourceRow = r + 1;
            for (let c = 1; c <= 4; c++) {
                newGridData[r * 5 + c] = sourceRow < totalRows ? gridData[sourceRow * 5 + c] : null;
            }
        }
        setGridData(newGridData);

        // 다음 선택될 셀을 첫 번째 빈 칸으로 설정
        let firstEmptyIndex = 0;
        while (firstEmptyIndex < WAIT_GRID_SIZE && (firstEmptyIndex % 5 === 0 || newGridData[firstEmptyIndex])) {
            firstEmptyIndex++;
        }
        setSelectedCell(firstEmptyIndex < WAIT_GRID_SIZE ? firstEmptyIndex : null);

        try {
            // DB에 경기 생성 및 시작 정보 기록
            await createMatch(gameId, clubId, p1.id, p2.id, p3.id, p4.id, []);
            await startMatch(clubId, p1.id, p2.id, p3.id, p4.id, targetCourtIndex + 1, gameId);

            const playerIds = [p1.id, p2.id, p3.id, p4.id];
            await Promise.all(playerIds.map((id) => gameOneUp(id)));

            // 로컬 상태(선수 경기 수) 업데이트
            const updatePlayerState = (p: any) => {
                if (playerIds.includes(p.id)) {
                    return {
                        ...p,
                        games: (p.games || 0) + 1,
                        gameDatas: [...(p.gameDatas || []), new Date()],
                    };
                }
                return p;
            };
            setWaitPlayerList((prev) => prev.map(updatePlayerState));
            setPlayers((prev) => prev.map(updatePlayerState));

            // 변경된 대기 게임판 정보를 DB에 저장
            const waitGameList = newGridData
                .map((p, index) => (p ? { point: index, playerid: p.id, clubid: clubId } : null))
                .filter((p) => p !== null);
            await resetWaitGames(clubId, waitGameList);
            // DB 작업 완료 후 로딩 상태 해제
            setCourts((prev) => {
                const newCourts = [...prev];
                if (newCourts[targetCourtIndex] && newCourts[targetCourtIndex].gameId === gameId) {
                    newCourts[targetCourtIndex] = { ...newCourts[targetCourtIndex], isLoading: false };
                }
                return newCourts;
            });
        } catch (e) {
            console.error(e);
            alert("게임 생성 중 오류가 발생했습니다.");
        }
    };

    /**
     * 대기 게임판에서 선수를 제거하는 핸들러
     * @param {number} index - 제거할 선수가 있는 셀의 인덱스
     */
    const handleRemovePlayerFromGrid = async (index: number) => {
        const newGridData = [...gridData];
        newGridData[index] = null;
        setGridData(newGridData);
        setSelectedCell(index);

        const waitGameList = newGridData
            .map((p, index) => (p ? { point: index, playerid: p.id, clubid: clubId } : null))
            .filter((p) => p !== null);
        await resetWaitGames(clubId, waitGameList);
    };

    /**
     * '경기 종료' 버튼 클릭 시 결과 입력 모달을 여는 핸들러
     * @param {number} index - 종료할 경기가 있는 코트의 인덱스
     */
    const handleGameEnd = (index: number) => {
        setGameResultModal({ isOpen: true, courtIndex: index });
    };

    /**
     * 진행 중인 경기를 취소하는 핸들러
     * @param {number} index - 취소할 경기가 있는 코트의 인덱스
     */
    const handleGameCancel = async (index: number) => {
        const courtToCancel = courts[index];
        if (!courtToCancel || !courtToCancel.gameId) return;

        if (confirm(`${index + 1}번 코트의 경기를 정말 취소하시겠습니까?`)) {
            // 화면에 먼저 반영 (Optimistic Update)
            setCourts((prev) => {
                const newCourts = [...prev];
                newCourts[index] = null;
                return newCourts;
            });

            const playerIds = [courtToCancel.p1.id, courtToCancel.p2.id, courtToCancel.p3.id, courtToCancel.p4.id];
            const updatePlayerState = (p: any) => {
                if (playerIds.includes(p.id)) {
                    return {
                        ...p,
                        games: Math.max(0, (p.games || 0) - 1),
                        gameDatas: p.gameDatas?.slice(0, -1) || [],
                    };
                }
                return p;
            };
            setWaitPlayerList((prev) => prev.map(updatePlayerState));
            setPlayers((prev) => prev.map(updatePlayerState));

            // 백그라운드에서 DB 처리
            try {
                await deleteMatch(courtToCancel.gameId);
                await Promise.all(playerIds.map((id) => oneGameDown(id)));
            } catch (e) {
                console.error("게임 취소 실패:", e);
                alert("게임 취소 중 오류가 발생했습니다.");
                // 필요시 여기에 UI 롤백 로직을 추가할 수 있습니다.
            }
        }
    };

    /**
     * 경기 결과 모달에서 승자를 확정하는 핸들러
     * @param {string[]} winnersKey - 승리한 선수의 키 배열 (e.g., ['p1', 'p3'])
     */
    const handleGameResult = async (winnersKey: string[]) => {
        const { courtIndex } = gameResultModal;
        if (courtIndex === null) return;

        const court = courts[courtIndex];
        if (!court) return;

        const isLeagueGame =
            court.p1?.isJoinLeague && court.p2?.isJoinLeague && court.p3?.isJoinLeague && court.p4?.isJoinLeague;

        const winnerIds = winnersKey.map((key) => court[key].id);

        setCourts((prev) => {
            const newCourts = [...prev];
            newCourts[courtIndex] = null;
            return newCourts;
        });
        setCourtPointer(courtIndex);
        setGameResultModal({ isOpen: false, courtIndex: null });

        await endMatch(court.gameId, winnerIds, isLeagueGame);
        console.log("court :", court);

        // 베팅 결과 정산 처리 (승자 확인 및 포인트 지급)
        await processBettingResult(court.gameId, winnerIds);

        // 경기 종료 후 최신 경기 결과(지난 경기)를 즉시 반영하기 위해 데이터를 다시 불러옵니다.
        fetchData();
    };

    /**
     * 선수 정보 수정 모달에서 정보를 저장하는 핸들러
     * @param {any} updatedPlayer - 수정된 선수 정보
     */
    const handleUpdatePlayer = async (updatedPlayer: any) => {
        await updatePlayer(updatedPlayer);
        setEditModal({ isOpen: false, player: null });
        fetchData();
    };

    /**
     * 선수의 경기 기록을 보는 모달을 여는 핸들러
     * @param {any} player - 기록을 볼 선수 정보
     */
    const handleHistoryClick = (player: any) => {
        setHistoryModal({ isOpen: true, player });
    };

    /**
     * 신규 선수를 생성하는 핸들러
     * @param {any} newPlayer - 생성할 선수 정보
     */
    const handleCreatePlayer = async (newPlayer: any) => {
        try {
            const createdPlayer = await createPlayer({ ...newPlayer, clubid: clubId });
            await pushWaitPlayerList(createdPlayer.id, clubId);

            // 대기 명단 맨 위에 추가
            setWaitPlayerList((prev) => [{ ...createdPlayer, clickedTime: new Date() }, ...prev]);
            // 전체 선수 목록에도 추가
            setPlayers((prev) => [...prev, createdPlayer]);

            setAddModalOpen(false);
            fetchData();
        } catch (e) {
            console.error("Failed to create player", e);
        }
    };

    /**
     * 특정 셀 인덱스가 속한 행의 4개 플레이어 셀 인덱스를 반환하는 함수
     * @param {number | null} index - 기준 셀 인덱스
     * @returns {number[]} 같은 행에 속한 4개 셀의 인덱스 배열
     */
    const getRowCells = (index: number | null) => {
        if (index === null) return [];
        const start = Math.floor(index / 5) * 5 + 1;
        return [start, start + 1, start + 2, start + 3];
    };

    /**
     * 특정 셀 인덱스가 속한 행의 선수들 이름을 문자열로 반환하는 함수
     * @param {number | null} index - 기준 셀 인덱스
     * @returns {string} 쉼표로 구분된 선수 이름 문자열
     */
    const getRowPlayerNames = (index: number | null) => {
        if (index === null) return "없음";
        const rowCellIndices = getRowCells(index);
        const playerNames = rowCellIndices
            .map((cellIndex) => gridData[cellIndex]?.name)
            .filter((name) => name)
            .join(", ");
        return playerNames || "없음";
    };

    const getRowPlayerIds = (index: number | null) => {
        if (index === null) return "없음";
        const rowCellIndices = getRowCells(index);
        const playerIds = rowCellIndices
            .map((cellIndex) => gridData[cellIndex]?.id)
            .filter((id) => id !== undefined && id !== null)
            .join(", ");
        return playerIds || "없음";
    };

    const getRowMatchIds = (index: number | null) => {
        if (index === null) return "없음";
        const rowCellIndices = getRowCells(index);
        const rowPlayers = rowCellIndices.map((i) => gridData[i]).filter((p) => p);
        if (rowPlayers.length === 0) return "선수 없음";

        // 배포 환경과 로컬 환경 간의 ID 타입 불일치(Number vs String)를 방지하기 위해 모두 String으로 강제 변환합니다.
        const rowPlayerIds = rowPlayers.map((p) => String(p.id));
        const matchingMatches = matches.filter((match: any) => {
            const matchPlayerIds = [match.player1id, match.player2id, match.player3id, match.player4id]
                .filter((id) => id !== null && id !== undefined)
                .map(String);

            // 선택된 행의 모든 선수가 해당 경기에 포함되어 있는지 확인
            return rowPlayerIds.every((rowPlayerId) => matchPlayerIds.includes(rowPlayerId));
        });

        if (matchingMatches.length === 0) return "없음";
        return matchingMatches
            .map((m: any) => {
                const names = [m.player1id, m.player2id, m.player3id, m.player4id]
                    .filter((id) => id !== null && id !== undefined)
                    .map((id) => players.find((p) => String(p.id) === String(id))?.name ?? "?")
                    .join(", ");
                return `[${names}]`;
            })
            .join(", ");
    };

    /**
     * 로딩 중일 때 로딩 컴포넌트를 표시합니다.
     */
    if (isScreenTooSmall === null || isLoading) {
        return <Loading />;
    }

    if (isScreenTooSmall && !forceShowMain) {
        return (
            <div className="flex h-screen items-center justify-center bg-gray-100 p-4 text-center">
                <div className="flex flex-col items-center gap-6">
                    <h1 className="text-xl md:text-2xl font-bold text-red-500 break-keep">
                        가로해상도가 1028이 넘는 태블릿이나 모니터를 사용해 주시기 바랍니다
                    </h1>
                    <div className="flex flex-wrap justify-center gap-4">
                        <Link
                            href="/home"
                            className="bg-blue-500 hover:bg-blue-600 text-white px-6 py-2 rounded-lg font-medium transition shadow-sm"
                        >
                            홈으로 돌아가기
                        </Link>
                        <Link
                            href="/board"
                            className="bg-indigo-500 hover:bg-indigo-600 text-white px-6 py-2 rounded-lg font-medium transition shadow-sm"
                        >
                            자유게시판
                        </Link>
                        <button
                            onClick={() => setForceShowMain(true)}
                            className="bg-gray-500 hover:bg-gray-600 text-white px-6 py-2 rounded-lg font-medium transition shadow-sm"
                        >
                            그래도 메인화면 들어가기
                        </button>
                    </div>
                </div>
            </div>
        );
    }

    let displayInfoCell = selectedCell;
    if (selectedCell !== null) {
        const rowIndices = getRowCells(selectedCell);
        const hasPlayers = rowIndices.some((idx) => gridData[idx]);
        if (!hasPlayers && selectedCell >= 5) {
            displayInfoCell = selectedCell - 5;
        }
    }

    return (
        <div className="flex h-screen p-4 gap-4">
            <div className="w-[70%] flex flex-col gap-4 min-h-0">
                <LeftTopSection
                    howManyCourts={howManyCourts}
                    courtPointer={courtPointer}
                    setCourtPointer={setCourtPointer}
                    courts={courts}
                    onGameEnd={handleGameEnd}
                    onGameCancel={handleGameCancel}
                />
                <div className="shrink-0 flex items-center justify-between p-2 bg-gray-100 rounded-md text-sm text-gray-700 relative">
                    <div className="w-full flex justify-center">
                        {displayInfoCell !== null ? <span>{getRowMatchIds(displayInfoCell)}</span> : "선택된 셀 없음"}
                    </div>
                    <button
                        className="absolute left-2 px-3 py-1 bg-teal-500 text-white text-xs rounded hover:bg-teal-600 transition-colors"
                        onClick={() => setShowMessagesModal(true)}
                    >
                        요청 메시지
                        {memberMessages.filter((m) => !m.isRead).length > 0 && (
                            <span className="ml-1 inline-flex items-center justify-center bg-white text-teal-600 font-bold rounded-full w-5 h-5 text-[10px]">
                                {memberMessages.filter((m) => !m.isRead).length}
                            </span>
                        )}
                    </button>
                    <button
                        className="absolute right-2 px-3 py-1 bg-indigo-500 text-white text-xs rounded hover:bg-indigo-600 transition-colors"
                        onClick={() => setShowQRModal(true)}
                    >
                        QR코드
                    </button>
                </div>
                <LeftBottomSection
                    selectedCell={selectedCell}
                    onCellClick={setSelectedCell}
                    gridData={gridData}
                    onRemovePlayer={handleRemovePlayerFromGrid}
                    onGameStart={handleGameStart}
                />
            </div>
            <RightSection
                waitPlayerList={sortedWaitPlayerList}
                onExit={handleExit}
                onPlayerClick={handlePlayerSelect}
                courts={courts}
                onSort={handleSort}
                currentSort={sortCriteria}
                nameCharIndex={nameCharIndex}
                onEdit={(player) => setEditModal({ isOpen: true, player })}
                onHistoryClick={handleHistoryClick}
                gridEntryCounts={gridEntryCounts}
            />

            <GameResultModal
                isOpen={gameResultModal.isOpen}
                onClose={() => setGameResultModal({ ...gameResultModal, isOpen: false })}
                players={gameResultModal.courtIndex !== null ? courts[gameResultModal.courtIndex] : null}
                onConfirm={handleGameResult}
            />

            <EditPlayerModal
                isOpen={editModal.isOpen}
                onClose={() => setEditModal({ ...editModal, isOpen: false })}
                player={editModal.player}
                onConfirm={handleUpdatePlayer}
            />

            <PlayerHistoryModal
                isOpen={historyModal.isOpen}
                onClose={() => setHistoryModal({ isOpen: false, player: null })}
                player={historyModal.player}
            />

            <AddPlayerModal
                isOpen={addModalOpen}
                onClose={() => setAddModalOpen(false)}
                onConfirm={handleCreatePlayer}
            />

            {showQRModal && (
                <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center">
                    <div className="bg-white rounded-lg p-6 flex flex-col items-center gap-4 relative">
                        <button
                            className="absolute top-2 right-2 text-gray-500 hover:text-gray-700 w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100"
                            onClick={() => setShowQRModal(false)}
                        >
                            <span className="text-2xl pb-1">×</span>
                        </button>
                        <h2 className="text-xl font-bold mt-2">뷰페이지 QR 코드</h2>
                        <img
                            src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(
                                typeof window !== "undefined"
                                    ? `${window.location.origin}/home/${clubId}/viewPage`
                                    : "",
                            )}`}
                            alt="View Page QR Code"
                            width={200}
                            height={200}
                        />
                        <p className="text-sm text-gray-500 text-center">
                            스마트폰 카메라로 스캔하여
                            <br />
                            해당 클럽 뷰페이지로 접속하세요.
                        </p>
                    </div>
                </div>
            )}

            {showMessagesModal && (
                <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-lg p-6 w-full max-w-lg max-h-[80vh] flex flex-col relative">
                        <button
                            className="absolute top-2 right-2 text-gray-500 hover:text-gray-700 w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-100"
                            onClick={() => setShowMessagesModal(false)}
                        >
                            <span className="text-2xl pb-1">×</span>
                        </button>
                        <h2 className="text-xl font-bold mb-4">요청 메시지</h2>
                        <div className="flex flex-col gap-3 overflow-y-auto">
                            {memberMessages.length === 0 ? (
                                <p className="text-gray-500 text-center py-8">도착한 요청 메시지가 없습니다.</p>
                            ) : (
                                memberMessages.map((msg) => (
                                    <div
                                        key={msg.id}
                                        className={`flex justify-between items-start gap-3 p-3 border rounded ${msg.isRead ? "bg-white" : "bg-gray-50"}`}
                                    >
                                        <div className="flex flex-col gap-1">
                                            <div className="flex items-center gap-2">
                                                <span className="font-bold text-gray-800">
                                                    {msg.userName || "익명"}
                                                </span>
                                                <span className="text-xs text-gray-400">
                                                    {new Date(msg.createdAt).toLocaleTimeString([], {
                                                        hour: "2-digit",
                                                        minute: "2-digit",
                                                    })}
                                                </span>
                                            </div>
                                            <p
                                                className={`text-sm whitespace-pre-wrap ${msg.isRead ? "text-gray-400" : "text-gray-700"}`}
                                            >
                                                {msg.message}
                                            </p>
                                        </div>
                                        {msg.isRead ? (
                                            <span className="shrink-0 text-gray-400 text-xs px-2 py-1">확인됨</span>
                                        ) : (
                                            <button
                                                className="shrink-0 bg-teal-500 text-white text-xs px-2 py-1 rounded hover:bg-teal-600 transition-colors"
                                                onClick={() => handleMarkMessageRead(msg.id)}
                                            >
                                                확인
                                            </button>
                                        )}
                                    </div>
                                ))
                            )}
                        </div>
                    </div>
                </div>
            )}

            <div className="fixed bottom-4 left-4">
                <button
                    className="bg-gray-500 text-white rounded-full w-12 h-12 flex items-center justify-center shadow-lg hover:bg-gray-600 transition-colors disabled:opacity-50"
                    onClick={handleManualRefresh}
                    disabled={isRefreshing}
                    title="새로고침"
                >
                    <svg
                        className={`w-6 h-6 ${isRefreshing ? "animate-spin" : ""}`}
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                    >
                        <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                        />
                    </svg>
                </button>
            </div>

            <div className="fixed bottom-4 right-4">
                <button
                    className="bg-blue-500 text-white rounded-full w-12 h-12 flex items-center justify-center shadow-lg hover:bg-blue-600 transition-colors"
                    onClick={() => {
                        // 이전에 열었을 때 선택/검색했던 상태가 남아있지 않도록 새로 열 때마다 초기화합니다.
                        setSelectedPlayerIds([]);
                        setSearchTerm("");
                        setShowPlayerList(true);
                    }}
                >
                    <span className="text-3xl pb-1">+</span>
                </button>
            </div>

            {showPlayerList && (
                <div className="fixed inset-0 bg-black/50 z-50">
                    <div className="absolute top-2 right-2 left-2 sm:left-auto sm:top-10 sm:right-10 bg-white rounded-lg w-auto sm:w-96 max-h-[75vh] sm:max-h-[80vh] flex flex-col">
                        <button
                            className="absolute top-2 right-2 text-gray-500 hover:text-gray-700"
                            onClick={() => {
                                setShowPlayerList(false);
                                setSelectedPlayerIds([]);
                                setSearchTerm("");
                            }}
                        >
                            <span className="text-2xl">×</span>
                        </button>
                        <div className="p-6 pb-0 shrink-0">
                            <div className="flex justify-between items-center mb-4 pr-6">
                                <h2 className="text-xl font-bold">Players List</h2>
                                <div className="flex gap-2">
                                    {selectedPlayerIds.length > 0 && (
                                        <button
                                            className="px-3 py-1 bg-blue-500 text-white text-sm rounded hover:bg-blue-600"
                                            onClick={() => {
                                                const playersToEnter = players.filter((p) =>
                                                    selectedPlayerIds.includes(p.id),
                                                );
                                                enterPlayers(playersToEnter);
                                                setSelectedPlayerIds([]);
                                                setSearchTerm("");
                                                setShowPlayerList(false);
                                            }}
                                        >
                                            선수입장 ({selectedPlayerIds.length})
                                        </button>
                                    )}
                                    {selectedPlayerIds.length === 0 && (
                                        <button
                                            className="px-3 py-1 bg-green-500 text-white text-sm rounded hover:bg-green-600"
                                            onClick={() => {
                                                setAddModalOpen(true);
                                                setShowPlayerList(false);
                                                setSelectedPlayerIds([]);
                                                setSearchTerm("");
                                            }}
                                        >
                                            선수 추가
                                        </button>
                                    )}
                                </div>
                            </div>
                            <input
                                type="text"
                                placeholder="이름 검색 (띄어쓰기하면 일치하는 선수 자동 선택)"
                                className="w-full p-2 mb-4 border border-gray-300 rounded"
                                value={searchTerm}
                                onChange={(e) => {
                                    const value = e.target.value;
                                    // 띄어쓰기를 입력하면, 그 직전까지 입력한 검색어와 일치하는 선수를
                                    // 자동으로 선택(체크)하고 검색어를 비워 다음 선수를 이어서 검색할 수 있게 합니다.
                                    if (value.endsWith(" ")) {
                                        const term = value.trim();
                                        if (term.length > 0) {
                                            // 이름/초성이 정확히 일치하는 선수를 우선 찾고,
                                            // 정확히 일치하는 사람이 없을 때는 부분 일치(includes)로 찾되,
                                            // 그 결과가 단 한 명일 때만 선택합니다(여러 명이면 동명이인/오매칭 우려로 선택하지 않음).
                                            const exactMatches = players.filter(
                                                (player) =>
                                                    player.name.toLowerCase() === term.toLowerCase() ||
                                                    getChosung(player.name) === term,
                                            );
                                            const partialMatches =
                                                exactMatches.length > 0
                                                    ? exactMatches
                                                    : players.filter(
                                                          (player) =>
                                                              player.name.toLowerCase().includes(term.toLowerCase()) ||
                                                              getChosung(player.name).includes(term),
                                                      );
                                            const matched =
                                                exactMatches.length > 0
                                                    ? partialMatches
                                                    : partialMatches.length === 1
                                                      ? [partialMatches[0]]
                                                      : [];
                                            if (matched.length > 0) {
                                                setSelectedPlayerIds((prev) => [
                                                    ...prev,
                                                    ...matched.map((p) => p.id).filter((id) => !prev.includes(id)),
                                                ]);
                                                // 모바일에서 키보드가 목록을 가려도 검색창 바로 아래에서
                                                // 누가 선택됐는지 바로 확인할 수 있게 안내합니다.
                                                showSearchFeedback(`✓ ${matched.map((p) => p.name).join(", ")} 선택됨`);
                                            } else if (partialMatches.length > 1) {
                                                showSearchFeedback(
                                                    `동명이인 ${partialMatches.length}명이라 선택 안 함: ${partialMatches
                                                        .map((p) => p.name)
                                                        .join(", ")}`,
                                                );
                                            } else {
                                                showSearchFeedback(`'${term}'과 일치하는 선수 없음`);
                                            }
                                        }
                                        setSearchTerm("");
                                        return;
                                    }
                                    setSearchTerm(value);
                                }}
                            />
                            {searchFeedback && (
                                <div className="mb-4 px-3 py-2 rounded bg-gray-800 text-white text-sm">
                                    {searchFeedback}
                                </div>
                            )}
                        </div>
                        <div className="flex flex-col gap-2 overflow-y-auto px-6 pb-6">
                            {players
                                .filter((player) => {
                                    const name = player.name;
                                    // 띄어쓰기로 여러 검색어(초성/이름 섞어서)를 입력하면 그 중 하나라도 일치하는 선수를 모두 보여줌
                                    const terms = searchTerm.split(/\s+/).filter((t) => t.length > 0);
                                    if (terms.length === 0) return true;
                                    return terms.some(
                                        (term) =>
                                            name.toLowerCase().includes(term.toLowerCase()) ||
                                            getChosung(name).includes(term),
                                    );
                                })
                                .sort((a, b) => a.name.localeCompare(b.name))
                                .map((player, index) => (
                                    <div
                                        key={index}
                                        // 이미 입장 중인 선수는 옅은 녹색으로 표시
                                        className={`flex items-center gap-3 p-3 border rounded hover:bg-gray-50 ${
                                            waitPlayerList.some((p) => p.id === player.id) ? "bg-green-100" : ""
                                        }`}
                                    >
                                        <input
                                            type="checkbox"
                                            className="w-5 h-5 flex-shrink-0 cursor-pointer accent-blue-500"
                                            checked={selectedPlayerIds.includes(player.id)}
                                            onClick={(e) => e.stopPropagation()}
                                            onChange={(e) => {
                                                setSelectedPlayerIds((prev) =>
                                                    e.target.checked
                                                        ? [...prev, player.id]
                                                        : prev.filter((id) => id !== player.id),
                                                );
                                            }}
                                        />
                                        <div
                                            className="flex items-center gap-3 cursor-pointer"
                                            onClick={() => {
                                                // 사진~이름 영역을 클릭하면 예전처럼 즉시 해당 선수만 입장시킵니다.
                                                enterPlayers([player]);
                                                setShowPlayerList(false);
                                                setSelectedPlayerIds([]);
                                                setSearchTerm("");
                                            }}
                                        >
                                            <div className="w-12 h-12 rounded-full bg-gray-200 overflow-hidden flex-shrink-0">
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
                                                    <div className="w-full h-full flex items-center justify-center text-gray-400 text-xs">
                                                        No Img
                                                    </div>
                                                )}
                                            </div>
                                            <div className="flex flex-col">
                                                <div className="flex items-center gap-2">
                                                    <span className="font-bold">{player.name}</span>
                                                    {player.isJoinLeague && (
                                                        <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 text-xs font-bold">
                                                            리그참가
                                                        </span>
                                                    )}
                                                </div>
                                                <span className="text-sm text-gray-500">
                                                    {player.age} • {player.grade}조
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}
